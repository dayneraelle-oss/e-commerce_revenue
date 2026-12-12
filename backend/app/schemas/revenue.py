from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict


class RevenueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    revenue_id: int
    payment_id: int
    gross_revenue: Decimal
    tax_amount: Decimal
    net_revenue: Decimal
    revenue_date: date


class RevenueSummary(BaseModel):
    total_revenue: Decimal
    total_orders: int
    total_customers: int
    total_products: int
    total_paid: Decimal
    total_tax: Decimal
    total_net_revenue: Decimal
    monthly_revenue: Decimal
    pending_payments: int


class DailyRevenue(BaseModel):
    date: date
    gross_revenue: Decimal
    tax_amount: Decimal
    net_revenue: Decimal
    payment_count: int


class MonthlyRevenue(BaseModel):
    year: int
    month: int
    label: str
    gross_revenue: Decimal
    tax_amount: Decimal
    net_revenue: Decimal
    order_count: int


class YearlyRevenue(BaseModel):
    year: int
    gross_revenue: Decimal
    tax_amount: Decimal
    net_revenue: Decimal
    order_count: int


class TopSellingProduct(BaseModel):
    product_id: int
    product_name: str
    total_quantity: int
    total_revenue: Decimal


class RevenueByCategory(BaseModel):
    category_id: int
    category_name: str
    total_revenue: Decimal
    total_quantity: int


class RevenueGrowth(BaseModel):
    year: int
    month: int
    label: str
    net_revenue: Decimal
    growth_percent: float


class DashboardStats(BaseModel):
    total_revenue: Decimal
    monthly_revenue: Decimal
    total_orders: int
    total_customers: int
    total_products: int
    pending_payments: int
    monthly_revenue_chart: list[MonthlyRevenue]
    revenue_by_category: list[RevenueByCategory]
    orders_per_month: list[MonthlyRevenue]
    top_selling_products: list[TopSellingProduct]
    revenue_growth: list[RevenueGrowth]
