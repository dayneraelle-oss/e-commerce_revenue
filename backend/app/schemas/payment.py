from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PaymentStatus = Literal["pending", "completed", "failed"]


class PaymentBase(BaseModel):
    order_id: int = Field(gt=0)
    amount_paid: Decimal = Field(ge=0)
    payment_method: str = Field(default="cash", max_length=50)
    payment_status: PaymentStatus = "completed"


class PaymentCreate(PaymentBase):
    pass


class PaymentUpdate(BaseModel):
    amount_paid: Decimal | None = Field(default=None, ge=0)
    payment_method: str | None = Field(default=None, max_length=50)
    payment_status: PaymentStatus | None = None


class PaymentOut(PaymentBase):
    model_config = ConfigDict(from_attributes=True)

    payment_id: int
    payment_date: datetime
    order_total: Decimal | None = None
    customer_name: str | None = None
