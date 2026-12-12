from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Date, ForeignKey, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.payment import Payment


class Revenue(Base):
    __tablename__ = "revenues"

    revenue_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    payment_id: Mapped[int] = mapped_column(
        ForeignKey("payments.payment_id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    gross_revenue: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    tax_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    net_revenue: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    revenue_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)

    payment: Mapped["Payment"] = relationship(back_populates="revenue")
