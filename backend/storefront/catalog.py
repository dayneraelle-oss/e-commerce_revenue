from datetime import datetime, timezone
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

async def rate_limit(request: Request):
    minute = int(monotonic() // 60)
    state = request.app.state
    if getattr(state, "catalog_minute", None) != minute:
        state.catalog_minute = minute
        state.catalog_counts = {}
    client = request.client.host if request.client else "unknown"
    count = state.catalog_counts.get(client, 0)
    if count >= 300 or (not count and len(state.catalog_counts) >= 20_000):
        raise HTTPException(status_code=429, headers={"Retry-After": str(60 - int(monotonic()) % 60)})
    state.catalog_counts[client] = count + 1


router = APIRouter(dependencies=[Depends(rate_limit)])

PRODUCTS = '''
FROM "Product" p JOIN "Category" c ON c.id = p."categoryId"
LEFT JOIN "ProductPhoto" f ON f."productId" = p.id
LEFT JOIN "User" s ON s.id = p."sellerId"
WHERE p.active AND c.active
'''
FIELDS = '''
p.id, p.sku, p.name, p.description, p.price, p.stock, p."imageUrl", p."videoUrl", p.active,
p."categoryId", c.name AS category_name, c.active AS category_active,
f.id AS photo_id, f."updatedAt" AS photo_updated, s.id AS seller_id, s.name AS seller_name
'''
ORDERS = {"newest": 'p."createdAt" DESC', "price_asc": "p.price ASC", "price_desc": "p.price DESC"}


def timestamp(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def product(row):
    result = {name: row[name] for name in (
        "sku", "name", "description", "price", "stock", "imageUrl", "videoUrl", "active",
    )}
    result.update(
        id=str(row.id), categoryId=str(row.categoryId),
        category={"id": str(row.categoryId), "name": row.category_name, "active": row.category_active},
        photo={"id": str(row.photo_id), "updatedAt": timestamp(row.photo_updated)} if row.photo_id else None,
        seller={"id": str(row.seller_id), "name": row.seller_name} if row.seller_id else None,
    )
    return result


@router.get("/categories")
def categories(request: Request):
    with request.app.state.engine.connect() as conn:
        rows = conn.execute(text('''
            SELECT id, name, active, "createdAt", "updatedAt"
            FROM "Category" WHERE active ORDER BY name
        ''')).mappings()
        return {"data": [dict(row, id=str(row.id), createdAt=timestamp(row.createdAt),
                              updatedAt=timestamp(row.updatedAt)) for row in rows]}


@router.get("/products")
def products(
    request: Request,
    page: Annotated[int, Query(ge=1, le=100000)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    search: Annotated[str | None, Query()] = None,
    categoryId: Annotated[UUID | None, Query()] = None,
    sellerId: Annotated[UUID | None, Query()] = None,
    sort: Literal["newest", "price_asc", "price_desc"] = "newest",
):
    conditions = PRODUCTS
    params = {"limit": limit, "offset": (page - 1) * limit}
    if categoryId:
        conditions += ' AND p."categoryId" = :category'
        params["category"] = categoryId
    if sellerId:
        conditions += ' AND p."sellerId" = :seller'
        params["seller"] = sellerId
    if search is not None:
        search = search.strip()
        if not 1 <= len(search) <= 200:
            return JSONResponse(status_code=422, content={"error": {
                "code": "VALIDATION", "message": "Check the supplied fields",
                "fields": [{"field": "search", "message": "Search must be 1 to 200 characters"}],
            }})
        conditions += " AND (p.name ILIKE :search ESCAPE '\\' OR p.sku ILIKE :search ESCAPE '\\')"
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        params["search"] = f"%{escaped}%"
    with request.app.state.engine.connect().execution_options(isolation_level="REPEATABLE READ") as conn:
        total = conn.execute(text(f"SELECT count(*) {conditions}"), params).scalar_one()
        rows = conn.execute(text(
            f"SELECT {FIELDS} {conditions} ORDER BY {ORDERS[sort]}, p.id LIMIT :limit OFFSET :offset"
        ), params).mappings()
        return {"data": [product(row) for row in rows], "meta": {"page": page, "limit": limit, "total": total}}


@router.get("/products/{product_id}")
def product_detail(product_id: UUID, request: Request):
    with request.app.state.engine.connect() as conn:
        row = conn.execute(text(f"SELECT {FIELDS} {PRODUCTS} AND p.id = :id"), {"id": product_id}).mappings().one_or_none()
    if row is None:
        return JSONResponse(status_code=404, content={"error": {"code": "NOT_FOUND", "message": "Resource not found"}})
    return {"data": product(row)}
