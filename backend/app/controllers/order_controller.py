from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.admin import Admin
from app.schemas.common import Page
from app.schemas.order import OrderCreate, OrderOut, OrderUpdate
from app.services.order_service import OrderService
from app.utils.dependencies import get_current_admin, require_admin

router = APIRouter(prefix="/orders", tags=["Orders"])


@router.get("", response_model=Page[OrderOut])
def list_orders(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    status_filter: str | None = Query(default=None, alias="status"),
    customer_id: int | None = None,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    items, total = OrderService.list(
        db,
        skip=skip,
        limit=limit,
        status_filter=status_filter,
        customer_id=customer_id,
    )
    return Page(items=items, total=total, skip=skip, limit=limit)


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return OrderService.get(db, order_id)


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return OrderService.create(db, payload)


@router.put("/{order_id}", response_model=OrderOut)
def update_order(
    order_id: int,
    payload: OrderUpdate,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return OrderService.update(db, order_id, payload)


@router.delete("/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_order(
    order_id: int,
    db: Session = Depends(get_db),
    _: Admin = Depends(require_admin),
):
    OrderService.delete(db, order_id)
    return None
