from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.admin import Admin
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
from app.services.revenue_service import RevenueService
from app.utils.dependencies import get_current_admin

router = APIRouter(prefix="/revenue", tags=["Revenue"])


@router.get("/summary", response_model=RevenueSummary)
def revenue_summary(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.summary(db)


@router.get("/daily", response_model=list[DailyRevenue])
def daily_revenue(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.daily(db)


@router.get("/monthly", response_model=list[MonthlyRevenue])
def monthly_revenue(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.monthly(db)


@router.get("/yearly", response_model=list[YearlyRevenue])
def yearly_revenue(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.yearly(db)


@router.get("/dashboard", response_model=DashboardStats)
def dashboard(db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)):
    return RevenueService.dashboard(db)


@router.get("/top-products", response_model=list[TopSellingProduct])
def top_products(
    limit: int = Query(5, ge=1, le=50),
    db: Session = Depends(get_db),
    _: Admin = Depends(get_current_admin),
):
    return RevenueService.top_selling_products(db, limit=limit)


@router.get("/by-category", response_model=list[RevenueByCategory])
def revenue_by_category(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.revenue_by_category(db)


@router.get("/orders-per-month", response_model=list[MonthlyRevenue])
def orders_per_month(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.orders_per_month(db)


@router.get("/growth", response_model=list[RevenueGrowth])
def revenue_growth(
    db: Session = Depends(get_db), _: Admin = Depends(get_current_admin)
):
    return RevenueService.revenue_growth(db)
