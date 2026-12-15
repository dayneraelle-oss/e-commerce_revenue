import asyncio
import os
import re
from contextlib import asynccontextmanager, suppress
from ipaddress import ip_address
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from starlette.background import BackgroundTask

from storefront import catalog

BACKEND = Path(__file__).resolve().parents[1]
API = "/api/v1"
MIGRATIONS = frozenset(path.parent.name for path in (BACKEND / "prisma" / "migrations").glob("*/migration.sql"))
HOP_HEADERS = {b"connection", b"keep-alive", b"proxy-authenticate", b"proxy-authorization",
               b"te", b"trailer", b"transfer-encoding", b"upgrade", b"proxy-connection"}


def error(status, code, message, **extra):
    return JSONResponse({"error": {"code": code, "message": message, **extra}}, status_code=status)


async def relay_logs(stdout):
    async for line in stdout:
        print(line.decode(errors="replace").rstrip(), flush=True)


@asynccontextmanager
async def lifespan(app):
    load_dotenv(BACKEND / ".env")
    url = make_url(os.environ["DATABASE_URL"])
    if url.query.get("schema", "public") != "public":
        raise RuntimeError("The Python storefront requires the public PostgreSQL schema")
    if url.query.get("sslaccept") == "strict" and url.query.get("sslmode") != "disable":
        url = url.update_query_dict({"sslmode": "verify-full"})
    # These URL options belong to Prisma, not libpq.
    url = url.difference_update_query([
        "schema", "connection_limit", "pool_timeout", "socket_timeout", "pgbouncer",
        "statement_cache_size", "sslaccept",
    ])
    engine = create_engine(url, pool_pre_ping=True, pool_timeout=10, connect_args={"connect_timeout": 10})
    transport = httpx.AsyncHTTPTransport(retries=0)
    process = None
    logs = None
    try:
        if os.getenv("NODE_ENV") == "production":
            worker = BACKEND / "dist" / "src" / "server.js"
            if not worker.is_file():
                raise RuntimeError("Build the compatibility API first: npm run build")
            command = ("node", str(worker))
        else:
            # A stale dist build can silently return 404s for newly added routes.
            command = ("node", "--import", "tsx", str(BACKEND / "src" / "server.ts"))
        process = await asyncio.create_subprocess_exec(
            *command, cwd=BACKEND, stdout=asyncio.subprocess.PIPE,
            env={**os.environ, "PORT": "0", "ERD_BIND_HOST": "127.0.0.1", "TRUST_PROXY_HOPS": "1"},
        )
        # dotenv and Node libraries can emit startup messages before the listener is ready.
        async with asyncio.timeout(30):
            line = await process.stdout.readline()
            while line and not re.fullmatch(rb"ERD API listening on (\d+)\r?\n", line):
                print(line.decode(errors="replace").rstrip(), flush=True)
                line = await process.stdout.readline()
        match = re.fullmatch(rb"ERD API listening on (\d+)\r?\n", line)
        if not match:
            raise RuntimeError("The compatibility API did not start")
        logs = asyncio.create_task(relay_logs(process.stdout))
        app.state.engine = engine
        app.state.transport = transport
        app.state.worker = process
        app.state.origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
        app.state.upstream = httpx.URL(f"http://127.0.0.1:{int(match[1])}")
        yield
    finally:
        if process and process.returncode is None:
            with suppress(ProcessLookupError):
                process.terminate()
            try:
                await asyncio.wait_for(process.wait(), timeout=5)
            except TimeoutError:
                with suppress(ProcessLookupError):
                    process.kill()
                await process.wait()
        if logs:
            await logs
        await transport.aclose()
        engine.dispose()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)


@app.middleware("http")
async def api_headers(request, call_next):
    response = await call_next(request)
    endpoint = request.scope.get("endpoint")
    if endpoint and endpoint.__module__ in {__name__, catalog.__name__} and endpoint is not proxy:
        response.headers["X-ERD-Handler"] = "python"
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Vary"] = "Origin"
        origin = request.headers.get("origin")
        if origin and origin == getattr(request.app.state, "origin", None):
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_request, exc):
    fields = [{"field": ".".join(map(str, item["loc"][1:])).replace("product_id", "id"),
               "message": item["msg"]} for item in exc.errors()]
    return error(422, "VALIDATION", "Check the supplied fields", fields=fields)


@app.exception_handler(SQLAlchemyError)
async def database_error(_request, _exc):
    return error(503, "UNAVAILABLE", "Database unavailable")


@app.exception_handler(HTTPException)
async def http_error(_request, exc):
    if exc.status_code == 429:
        response = error(429, "RATE_LIMIT", "Too many requests. Try again later.")
        response.headers.update(exc.headers or {})
        return response
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)


@app.get(f"{API}/health")
def health(request: Request):
    if request.app.state.worker.returncode is not None:
        return error(503, "UNAVAILABLE", "Compatibility API unavailable")
    with request.app.state.engine.connect() as conn:
        ledger = conn.execute(text("SELECT to_regclass('public._prisma_migrations')")).scalar_one()
        applied = set(conn.execute(text('''
            SELECT migration_name FROM public."_prisma_migrations"
            WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ''')).scalars()) if ledger else set()
    if not MIGRATIONS or not MIGRATIONS.issubset(applied):
        return error(503, "SCHEMA_NOT_READY", "Database setup is incomplete. Ask the store operator to apply the pending migrations.")
    return {"data": {"status": "ok"}}


app.include_router(catalog.router, prefix=API)


def end_to_end_headers(headers, extra=()):
    excluded = HOP_HEADERS.union(extra)
    for name, value in headers:
        if name.lower() == b"connection":
            excluded.update(part.strip().lower() for part in value.split(b","))
    return [(name.lower(), value) for name, value in headers if name.lower() not in excluded]


@app.api_route("/{path:path}", methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy(request: Request):
    path = request.scope["path"]
    if path != API and not path.startswith(API + "/"):
        return error(404, "NOT_FOUND", "Resource not found")
    raw_path = request.scope.get("raw_path")
    if raw_path is None:
        raw_path = request.url.raw_path
    elif query := request.scope["query_string"]:
        raw_path += b"?" + query
    headers = end_to_end_headers(request.headers.raw, {
        b"host", b"forwarded", b"x-forwarded-for", b"x-forwarded-host", b"x-forwarded-proto",
    })
    if request.client:
        with suppress(ValueError):
            headers.append((b"x-forwarded-for", str(ip_address(request.client.host)).encode("ascii")))
    try:
        outgoing = httpx.Request(
            request.method, request.app.state.upstream.copy_with(raw_path=raw_path), headers=headers,
            content=request.stream() if "content-length" in request.headers or "transfer-encoding" in request.headers else None,
            extensions={"timeout": httpx.Timeout(60.0, connect=5.0).as_dict()},
        )
        upstream = await request.app.state.transport.handle_async_request(outgoing)
    except (httpx.TransportError, httpx.InvalidURL):
        return error(503, "UNAVAILABLE", "Compatibility API unavailable")
    response = StreamingResponse(upstream.aiter_raw(), status_code=upstream.status_code,
                                 background=BackgroundTask(upstream.aclose))
    response.raw_headers = end_to_end_headers(upstream.headers.raw, {b"server", b"date"})
    return response
