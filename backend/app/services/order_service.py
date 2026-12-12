from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.models.customer import Customer
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.schemas.order import OrderCreate, OrderUpdate


class OrderService:
    @staticmethod
    def _base_query(db: Session):
        return db.query(Order).options(
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.customer),
        )

    @staticmethod
    def _attach_derived(order: Order) -> Order:
        order.customer_name = (
            f"{order.customer.first_name} {order.customer.last_name}"
            if order.customer
            else None
        )
        for item in order.items:
            item.product_name = item.product.product_name if item.product else None
        return order

    @staticmethod
    def list(
        db: Session,
        skip: int = 0,
        limit: int = 100,
        status_filter: str | None = None,
        customer_id: int | None = None,
    ) -> tuple[list[Order], int]:
        query = OrderService._base_query(db)
        if status_filter:
            query = query.filter(Order.order_status == status_filter)
        if customer_id is not None:
            query = query.filter(Order.customer_id == customer_id)
        total = query.count()
        orders = (
            query.order_by(Order.order_id.desc()).offset(skip).limit(limit).all()
        )
        return [OrderService._attach_derived(o) for o in orders], total

    @staticmethod
    def get(db: Session, order_id: int) -> Order:
        order = OrderService._base_query(db).filter(Order.order_id == order_id).first()
        if not order:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Order not found"
            )
        return OrderService._attach_derived(order)

    @staticmethod
    def create(db: Session, payload: OrderCreate) -> Order:
        customer = db.get(Customer, payload.customer_id)
        if not customer:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Customer does not exist"
            )

        order = Order(
            customer_id=payload.customer_id, order_status=payload.order_status
        )

        try:
            db.add(order)
            db.flush()

            total = Decimal("0")
            for item in payload.items:
                product = db.get(Product, item.product_id)
                if not product:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Product {item.product_id} does not exist",
                    )
                if item.quantity > product.stock_quantity:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=(
                            f"Insufficient stock for '{product.product_name}'. "
                            f"Available: {product.stock_quantity}"
                        ),
                    )

                unit_price = (
                    item.unit_price if item.unit_price is not None else product.price
                )
                subtotal = (unit_price * item.quantity).quantize(Decimal("0.01"))

                product.stock_quantity -= item.quantity
                if product.stock_quantity == 0 and product.status == "active":
                    product.status = "out_of_stock"

                db.add(
                    OrderItem(
                        order_id=order.order_id,
                        product_id=product.product_id,
                        quantity=item.quantity,
                        unit_price=unit_price,
                        subtotal=subtotal,
                    )
                )
                total += subtotal

            order.total_amount = total.quantize(Decimal("0.01"))
            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to create order: {exc}",
            ) from exc

        db.refresh(order)
        return OrderService.get(db, order.order_id)

    @staticmethod
    def _restore_stock(db: Session, order: Order) -> None:
        for item in order.items:
            product = db.get(Product, item.product_id)
            if product:
                product.stock_quantity += item.quantity
                if product.stock_quantity > 0 and product.status == "out_of_stock":
                    product.status = "active"

    @staticmethod
    def update(db: Session, order_id: int, payload: OrderUpdate) -> Order:
        order = OrderService.get(db, order_id)
        data = payload.model_dump(exclude_unset=True)

        try:
            if "customer_id" in data:
                customer = db.get(Customer, data["customer_id"])
                if not customer:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Customer does not exist",
                    )
                order.customer_id = data["customer_id"]

            if "order_status" in data:
                order.order_status = data["order_status"]

            if "items" in data and data["items"] is not None:
                if order.payment is not None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Cannot modify items of an order that already has a payment",
                    )

                OrderService._restore_stock(db, order)
                for existing in list(order.items):
                    db.delete(existing)
                db.flush()

                total = Decimal("0")
                for item in payload.items or []:
                    product = db.get(Product, item.product_id)
                    if not product:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Product {item.product_id} does not exist",
                        )
                    if item.quantity > product.stock_quantity:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=(
                                f"Insufficient stock for '{product.product_name}'. "
                                f"Available: {product.stock_quantity}"
                            ),
                        )
                    unit_price = (
                        item.unit_price if item.unit_price is not None else product.price
                    )
                    subtotal = (unit_price * item.quantity).quantize(Decimal("0.01"))

                    product.stock_quantity -= item.quantity
                    if product.stock_quantity == 0 and product.status == "active":
                        product.status = "out_of_stock"

                    db.add(
                        OrderItem(
                            order_id=order.order_id,
                            product_id=product.product_id,
                            quantity=item.quantity,
                            unit_price=unit_price,
                            subtotal=subtotal,
                        )
                    )
                    total += subtotal

                order.total_amount = total.quantize(Decimal("0.01"))

            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to update order: {exc}",
            ) from exc

        return OrderService.get(db, order.order_id)

    @staticmethod
    def delete(db: Session, order_id: int) -> None:
        order = OrderService.get(db, order_id)
        try:
            OrderService._restore_stock(db, order)
            db.delete(order)
            db.commit()
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to delete order: {exc}",
            ) from exc
