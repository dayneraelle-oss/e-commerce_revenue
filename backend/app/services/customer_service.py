from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.schemas.customer import CustomerCreate, CustomerUpdate


class CustomerService:
    @staticmethod
    def list(
        db: Session, skip: int = 0, limit: int = 100, search: str | None = None
    ) -> tuple[list[Customer], int]:
        query = db.query(Customer)
        if search:
            term = f"%{search.lower()}%"
            query = query.filter(
                or_(
                    Customer.first_name.ilike(term),
                    Customer.last_name.ilike(term),
                    Customer.email.ilike(term),
                )
            )
        total = query.count()
        items = (
            query.order_by(Customer.customer_id.desc()).offset(skip).limit(limit).all()
        )
        return items, total

    @staticmethod
    def get(db: Session, customer_id: int) -> Customer:
        customer = db.get(Customer, customer_id)
        if not customer:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found"
            )
        return customer

    @staticmethod
    def create(db: Session, payload: CustomerCreate) -> Customer:
        exists = db.query(Customer).filter(Customer.email == payload.email).first()
        if exists:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A customer with that email already exists",
            )
        customer = Customer(**payload.model_dump())
        db.add(customer)
        db.commit()
        db.refresh(customer)
        return customer

    @staticmethod
    def update(db: Session, customer_id: int, payload: CustomerUpdate) -> Customer:
        customer = CustomerService.get(db, customer_id)
        data = payload.model_dump(exclude_unset=True)

        if "email" in data and data["email"] != customer.email:
            exists = (
                db.query(Customer)
                .filter(Customer.email == data["email"], Customer.customer_id != customer_id)
                .first()
            )
            if exists:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A customer with that email already exists",
                )

        for field, value in data.items():
            setattr(customer, field, value)

        db.commit()
        db.refresh(customer)
        return customer

    @staticmethod
    def delete(db: Session, customer_id: int) -> None:
        customer = CustomerService.get(db, customer_id)
        db.delete(customer)
        db.commit()
