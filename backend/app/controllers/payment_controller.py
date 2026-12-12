from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.admin import Admin
from app.schemas.common import Page
from app.schemas.payment import PaymentCreate, PaymentOut, PaymentUpdate
from app.services.payment_service import PaymentService
from app.utils.dependencies import get_current_admin, require_admin

router = APIRouter(prefix="/payments", tags=["Payments"])


@router.get("", response_model=Page[PaymentOut])
def list_payments(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    items, total = PaymentService.list(
        db, skip=skip, limit=limit, status_filter=status_filter
    )
    return Page(items=items, total=total, skip=skip, limit=limit)


@router.get("/{payment_id}", response_model=PaymentOut)
def get_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return PaymentService.get(db, payment_id)


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def create_payment(
    payload: PaymentCreate,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return PaymentService.create(db, payload)


@router.put("/{payment_id}", response_model=PaymentOut)
def update_payment(
    payment_id: int,
    payload: PaymentUpdate,
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return PaymentService.update(db, payment_id, payload)


@router.delete("/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _: Admin = Depends(require_admin),
):
    PaymentService.delete(db, payment_id)
    return None
