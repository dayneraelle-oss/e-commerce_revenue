from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import models  # noqa: F401  (register all ORM models on Base.metadata)
from app.config import settings
from app.controllers import (
    auth_controller,
    category_controller,
    customer_controller,
    order_controller,
    payment_controller,
    product_controller,
    revenue_controller,
)
from app.database.base import Base
from app.database.connection import engine, get_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure tables exist even if Alembic has not been run yet.
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Backend API for managing products, orders, payments and revenue.",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_prefix = settings.API_PREFIX

app.include_router(auth_controller.router, prefix=api_prefix)
app.include_router(customer_controller.router, prefix=api_prefix)
app.include_router(category_controller.router, prefix=api_prefix)
app.include_router(product_controller.router, prefix=api_prefix)
app.include_router(order_controller.router, prefix=api_prefix)
app.include_router(payment_controller.router, prefix=api_prefix)
app.include_router(revenue_controller.router, prefix=api_prefix)


@app.get("/", tags=["Health"])
def root():
    return {"message": f"{settings.APP_NAME} API", "docs": "/docs"}


@app.get(f"{api_prefix}/health", tags=["Health"])
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        database = "ok"
    except Exception:
        database = "unavailable"

    healthy = database == "ok"
    return JSONResponse(
        {"status": "ok" if healthy else "degraded", "database": database},
        status_code=200 if healthy else 503,
    )
