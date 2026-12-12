from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.models.order import Order
from app.models.payment import Payment
from app.models.revenue import Revenue
from app.schemas.payment import PaymentCreate, PaymentUpdate


class PaymentService:
    @staticmethod
    def _base_query(db: Session):
        return db.query(Payment).options(
            selectinload(Payment.order).selectinload(Order.customer)
        )

    @staticmethod
    def _attach_derived(payment: Payment) -> Payment:
        order = payment.order
        payment.order_total = order.total_amount if order else None
        payment.customer_name = (
            f"{order.customer.first_name} {order.customer.last_name}"
            if order and order.customer
            else None
        )
        return payment

    @staticmethod
    def _build_revenue(payment: Payment) -> Revenue:
        gross = Decimal(payment.amount_paid)
        tax = (gross * Decimal(str(settings.TAX_RATE))).quantize(Decimal("0.01"))
        net = (gross - tax).quantize(Decimal("0.01"))
        revenue_date = (
            payment.payment_date.date()
            if payment.payment_date
            else date.today()
        )
        return Revenue(
            payment_id=payment.payment_id,
            gross_revenue=gross,
            tax_amount=tax,
            net_revenue=net,
            revenue_date=revenue_date,
        )

    @staticmethod
    def list(
        db: Session, skip: int = 0, limit: int = 100, status_filter: str | None = None
    ) -> tuple[list[Payment], int]:
        query = PaymentService._base_query(db)
        if status_filter:
            query = query.filter(Payment.payment_status == status_filter)
        total = query.count()
        payments = (
            query.order_by(Payment.payment_id.desc()).offset(skip).limit(limit).all()
        )
        return [PaymentService._attach_derived(p) for p in payments], total

    @staticmethod
    def get(db: Session, payment_id: int) -> Payment:
        payment = (
            PaymentService._base_query(db)
            .filter(Payment.payment_id == payment_id)
            .first()
        )
        if not payment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found"
            )
        return PaymentService._attach_derived(payment)

    @staticmethod
    def create(db: Session, payload: PaymentCreate) -> Payment:
        order = db.get(Order, payload.order_id)
        if not order:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Order does not exist"
            )

        existing = db.query(Payment).filter(Payment.order_id == payload.order_id).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A payment already exists for this order",
            )

        try:
            payment = Payment(**payload.model_dump())
            db.add(payment)
            db.flush()

            if payment.payment_status == "completed":
                db.refresh(payment)
                db.add(PaymentService._build_revenue(payment))
                order.order_status = "paid"

            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to record payment: {exc}",
            ) from exc

        return PaymentService.get(db, payment.payment_id)

    @staticmethod
    def update(db: Session, payment_id: int, payload: PaymentUpdate) -> Payment:
        payment = PaymentService.get(db, payment_id)
        data = payload.model_dump(exclude_unset=True)

        try:
            for field, value in data.items():
                setattr(payment, field, value)

            db.flush()
            db.refresh(payment)

            revenue = (
                db.query(Revenue).filter(Revenue.payment_id == payment.payment_id).first()
            )

            if payment.payment_status == "completed":
                if revenue:
                    fresh = PaymentService._build_revenue(payment)
                    revenue.gross_revenue = fresh.gross_revenue
                    revenue.tax_amount = fresh.tax_amount
                    revenue.net_revenue = fresh.net_revenue
                else:
                    db.add(PaymentService._build_revenue(payment))
                if payment.order:
                    payment.order.order_status = "paid"
            else:
                if revenue:
                    db.delete(revenue)
                if payment.order and payment.order.order_status == "paid":
                    payment.order.order_status = "pending"

            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to update payment: {exc}",
            ) from exc

        return PaymentService.get(db, payment.payment_id)

    @staticmethod
    def delete(db: Session, payment_id: int) -> None:
        payment = PaymentService.get(db, payment_id)
        order = payment.order

        try:
            revenue = (
                db.query(Revenue).filter(Revenue.payment_id == payment.payment_id).first()
            )
            if revenue:
                db.delete(revenue)
                db.flush()

            if order is not None and order.order_status == "paid":
                order.order_status = "pending"

            db.delete(payment)
            db.commit()
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to delete payment: {exc}",
            ) from exc
