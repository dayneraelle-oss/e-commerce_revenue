# Python storefront API

The public API starts with `python -m storefront` from `backend`. FastAPI handles `/api/v1/health`, `/api/v1/categories`, `/api/v1/products`, and `/api/v1/products/{id}` directly against the existing PostgreSQL schema. The Python responses include `X-ERD-Handler: python` for verification.

During migration, FastAPI forwards the other `/api/v1` endpoints to a private Express worker that it starts automatically. This preserves the existing React frontend, user accounts, COD checkout, seller tools, reporting, notifications, and photo access rules. Prisma remains the only migration tool for this database. The older FastAPI dashboard in `backend/app` is a separate app; its Alembic migrations should not be run against the storefront database.

Local startup runs the worker from TypeScript source. After backend edits, restart `python -m storefront`. With `NODE_ENV=production`, the worker instead runs the compiled build produced by the Docker image.

## Deploy

Use `backend/Dockerfile` with the `backend` build context for a service that includes both runtimes. Use `npx prisma migrate deploy` as the release command and keep the `/api/v1/health` health check. Configure the same `DATABASE_URL` (with the `public` schema), `FRONTEND_ORIGIN`, `SESSION_SECRET`, and provider settings as before. The container defaults to port `4000` and honors `PORT`. Behind a reverse proxy, set `FORWARDED_ALLOW_IPS` to the actual trusted proxy addresses if client IPs are forwarded. The private compatibility worker does not need its own public port. The Vercel API rewrite is unchanged.

## Verify locally

Run `python -m unittest discover -s tests -p 'test_*.py'` from `backend`. Set `ERD_STOREFRONT_TESTS=1` with a migrated, demo-seeded database to include the storefront API tests; set `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` to include the administrator session test. When `E2E_START_SERVICES=true`, Playwright starts the Python API automatically. Activate the backend virtual environment or set `E2E_PYTHON_API_COMMAND` to use a particular Python executable.
