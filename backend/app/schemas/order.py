from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

OrderStatus = Literal[
    "pending", "processing", "shipped", "delivered", "paid", "cancelled"
]


class OrderItemCreate(BaseModel):
    product_id: int = Field(gt=0)
    quantity: int = Field(gt=0)
    unit_price: Decimal | None = Field(default=None, ge=0)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    order_item_id: int
    product_id: int
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    product_name: str | None = None


class OrderCreate(BaseModel):
    customer_id: int = Field(gt=0)
    items: list[OrderItemCreate] = Field(min_length=1)
    order_status: OrderStatus = "pending"


class OrderUpdate(BaseModel):
    customer_id: int | None = Field(default=None, gt=0)
    order_status: OrderStatus | None = None
    items: list[OrderItemCreate] | None = None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    order_id: int
    customer_id: int
    customer_name: str | None = None
    order_date: datetime
    total_amount: Decimal
    order_status: str
    items: list[OrderItemOut] = []
