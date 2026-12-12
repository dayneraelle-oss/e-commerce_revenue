from datetime import date
from decimal import Decimal

from sqlalchemy import extract, func
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.customer import Customer
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.payment import Payment
from app.models.product import Product
from app.models.revenue import Revenue
from app.schemas.revenue import (
    DailyRevenue,
    DashboardStats,
    MonthlyRevenue,
    RevenueByCategory,
    RevenueGrowth,
    RevenueSummary,
    TopSellingProduct,
    YearlyRevenue,
)

CENT = Decimal("0.01")


def _d(value) -> Decimal:
    if value is None:
        return Decimal("0.00")
    return Decimal(str(value)).quantize(CENT)


class RevenueService:
    @staticmethod
    def summary(db: Session) -> RevenueSummary:
        total_revenue = _d(
            db.query(func.coalesce(func.sum(Revenue.gross_revenue), 0)).scalar()
        )
        total_tax = _d(
            db.query(func.coalesce(func.sum(Revenue.tax_amount), 0)).scalar()
        )
        total_net = _d(
            db.query(func.coalesce(func.sum(Revenue.net_revenue), 0)).scalar()
        )
        total_paid = _d(
            db.query(func.coalesce(func.sum(Payment.amount_paid), 0))
            .filter(Payment.payment_status == "completed")
            .scalar()
        )

        today = date.today()
        monthly_revenue = _d(
            db.query(func.coalesce(func.sum(Revenue.gross_revenue), 0))
            .filter(extract("year", Revenue.revenue_date) == today.year)
            .filter(extract("month", Revenue.revenue_date) == today.month)
            .scalar()
        )

        total_orders = int(db.query(func.count(Order.order_id)).scalar() or 0)
        total_customers = int(db.query(func.count(Customer.customer_id)).scalar() or 0)
        total_products = int(db.query(func.count(Product.product_id)).scalar() or 0)
        pending_payments = int(
            db.query(func.count(Payment.payment_id))
            .filter(Payment.payment_status == "pending")
            .scalar()
            or 0
        )

        return RevenueSummary(
            total_revenue=total_revenue,
            total_orders=total_orders,
            total_customers=total_customers,
            total_products=total_products,
            total_paid=total_paid,
            total_tax=total_tax,
            total_net_revenue=total_net,
            monthly_revenue=monthly_revenue,
            pending_payments=pending_payments,
        )

    @staticmethod
    def daily(db: Session) -> list[DailyRevenue]:
        rows = (
            db.query(
                Revenue.revenue_date.label("date"),
                func.coalesce(func.sum(Revenue.gross_revenue), 0).label("gross"),
                func.coalesce(func.sum(Revenue.tax_amount), 0).label("tax"),
                func.coalesce(func.sum(Revenue.net_revenue), 0).label("net"),
                func.count(Revenue.revenue_id).label("count"),
            )
            .group_by(Revenue.revenue_date)
            .order_by(Revenue.revenue_date)
            .all()
        )
        return [
            DailyRevenue(
                date=r.date,
                gross_revenue=_d(r.gross),
                tax_amount=_d(r.tax),
                net_revenue=_d(r.net),
                payment_count=int(r.count),
            )
            for r in rows
        ]

    @staticmethod
    def monthly(db: Session) -> list[MonthlyRevenue]:
        year_col = extract("year", Revenue.revenue_date)
        month_col = extract("month", Revenue.revenue_date)
        rows = (
            db.query(
                year_col.label("year"),
                month_col.label("month"),
                func.coalesce(func.sum(Revenue.gross_revenue), 0).label("gross"),
                func.coalesce(func.sum(Revenue.tax_amount), 0).label("tax"),
                func.coalesce(func.sum(Revenue.net_revenue), 0).label("net"),
                func.count(Revenue.revenue_id).label("count"),
            )
            .group_by(year_col, month_col)
            .order_by(year_col, month_col)
            .all()
        )
        return [
            MonthlyRevenue(
                year=int(r.year),
                month=int(r.month),
                label=f"{int(r.year)}-{int(r.month):02d}",
                gross_revenue=_d(r.gross),
                tax_amount=_d(r.tax),
                net_revenue=_d(r.net),
                order_count=int(r.count),
            )
            for r in rows
        ]

    @staticmethod
    def yearly(db: Session) -> list[YearlyRevenue]:
        year_col = extract("year", Revenue.revenue_date)
        rows = (
            db.query(
                year_col.label("year"),
                func.coalesce(func.sum(Revenue.gross_revenue), 0).label("gross"),
                func.coalesce(func.sum(Revenue.tax_amount), 0).label("tax"),
                func.coalesce(func.sum(Revenue.net_revenue), 0).label("net"),
                func.count(Revenue.revenue_id).label("count"),
            )
            .group_by(year_col)
            .order_by(year_col)
            .all()
        )
        return [
            YearlyRevenue(
                year=int(r.year),
                gross_revenue=_d(r.gross),
                tax_amount=_d(r.tax),
                net_revenue=_d(r.net),
                order_count=int(r.count),
            )
            for r in rows
        ]

    @staticmethod
    def top_selling_products(db: Session, limit: int = 5) -> list[TopSellingProduct]:
        rows = (
            db.query(
                Product.product_id,
                Product.product_name,
                func.coalesce(func.sum(OrderItem.quantity), 0).label("qty"),
                func.coalesce(func.sum(OrderItem.subtotal), 0).label("revenue"),
            )
            .join(OrderItem, OrderItem.product_id == Product.product_id)
            .join(Order, Order.order_id == OrderItem.order_id)
            .join(Payment, Payment.order_id == Order.order_id)
            .filter(Payment.payment_status == "completed")
            .group_by(Product.product_id, Product.product_name)
            .order_by(func.sum(OrderItem.quantity).desc())
            .limit(limit)
            .all()
        )
        return [
            TopSellingProduct(
                product_id=r.product_id,
                product_name=r.product_name,
                total_quantity=int(r.qty),
                total_revenue=_d(r.revenue),
            )
            for r in rows
        ]

    @staticmethod
    def revenue_by_category(db: Session) -> list[RevenueByCategory]:
        rows = (
            db.query(
                Category.category_id,
                Category.category_name,
                func.coalesce(func.sum(OrderItem.subtotal), 0).label("revenue"),
                func.coalesce(func.sum(OrderItem.quantity), 0).label("qty"),
            )
            .join(Product, Product.category_id == Category.category_id)
            .join(OrderItem, OrderItem.product_id == Product.product_id)
            .join(Order, Order.order_id == OrderItem.order_id)
            .join(Payment, Payment.order_id == Order.order_id)
            .filter(Payment.payment_status == "completed")
            .group_by(Category.category_id, Category.category_name)
            .order_by(func.sum(OrderItem.subtotal).desc())
            .all()
        )
        return [
            RevenueByCategory(
                category_id=r.category_id,
                category_name=r.category_name,
                total_revenue=_d(r.revenue),
                total_quantity=int(r.qty),
            )
            for r in rows
        ]

    @staticmethod
    def orders_per_month(db: Session) -> list[MonthlyRevenue]:
        year_col = extract("year", Order.order_date)
        month_col = extract("month", Order.order_date)
        rows = (
            db.query(
                year_col.label("year"),
                month_col.label("month"),
                func.coalesce(func.sum(Order.total_amount), 0).label("total"),
                func.count(Order.order_id).label("count"),
            )
            .group_by(year_col, month_col)
            .order_by(year_col, month_col)
            .all()
        )
        return [
            MonthlyRevenue(
                year=int(r.year),
                month=int(r.month),
                label=f"{int(r.year)}-{int(r.month):02d}",
                gross_revenue=_d(r.total),
                tax_amount=Decimal("0.00"),
                net_revenue=_d(r.total),
                order_count=int(r.count),
            )
            for r in rows
        ]

    @staticmethod
    def revenue_growth(db: Session) -> list[RevenueGrowth]:
        monthly = RevenueService.monthly(db)
        result: list[RevenueGrowth] = []
        previous: Decimal | None = None
        for row in monthly:
            if previous is None or previous == 0:
                growth = 0.0
            else:
                growth = float(
                    ((row.net_revenue - previous) / previous * 100).quantize(Decimal("0.01"))
                )
            result.append(
                RevenueGrowth(
                    year=row.year,
                    month=row.month,
                    label=row.label,
                    net_revenue=row.net_revenue,
                    growth_percent=growth,
                )
            )
            previous = row.net_revenue
        return result

    @staticmethod
    def dashboard(db: Session) -> DashboardStats:
        summary = RevenueService.summary(db)
        monthly_chart = RevenueService.monthly(db)[-12:]
        return DashboardStats(
            total_revenue=summary.total_revenue,
            monthly_revenue=summary.monthly_revenue,
            total_orders=summary.total_orders,
            total_customers=summary.total_customers,
            total_products=summary.total_products,
            pending_payments=summary.pending_payments,
            monthly_revenue_chart=monthly_chart,
            revenue_by_category=RevenueService.revenue_by_category(db),
            orders_per_month=RevenueService.orders_per_month(db)[-12:],
            top_selling_products=RevenueService.top_selling_products(db),
            revenue_growth=RevenueService.revenue_growth(db)[-12:],
        )
