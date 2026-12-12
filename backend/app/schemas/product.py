from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProductStatus = Literal["active", "inactive", "out_of_stock"]


class ProductBase(BaseModel):
    category_id: int = Field(gt=0)
    product_name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    price: Decimal = Field(ge=0)
    stock_quantity: int = Field(ge=0, default=0)
    status: ProductStatus = "active"


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    category_id: int | None = Field(default=None, gt=0)
    product_name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    price: Decimal | None = Field(default=None, ge=0)
    stock_quantity: int | None = Field(default=None, ge=0)
    status: ProductStatus | None = None


class ProductOut(ProductBase):
    model_config = ConfigDict(from_attributes=True)

    product_id: int
    created_at: datetime
    category_name: str | None = None
