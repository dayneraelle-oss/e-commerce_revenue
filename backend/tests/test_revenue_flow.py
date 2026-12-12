from datetime import datetime, timezone
from decimal import Decimal
import unittest

from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401  (register models)
from app.database.base import Base
from app.models.admin import Admin
from app.models.category import Category
from app.models.customer import Customer
from app.models.order import Order
from app.models.payment import Payment
from app.models.product import Product
from app.models.revenue import Revenue
from app.schemas.admin import AdminCreate, AdminLogin
from app.schemas.order import OrderCreate, OrderItemCreate
from app.schemas.payment import PaymentCreate, PaymentUpdate
from app.schemas.product import ProductCreate
from app.services.auth_service import AuthService
from app.services.category_service import CategoryService
from app.services.customer_service import CustomerService
from app.services.order_service import OrderService
from app.services.payment_service import PaymentService
from app.services.revenue_service import RevenueService
from app.utils.security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
)

CENT = Decimal("0.01")


class BaseTestCase(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )
        self.db = self.Session()

        self.customer = Customer(
            first_name="Test", last_name="Buyer", email="buyer@example.com"
        )
        self.category = Category(category_name="Electronics")
        self.db.add_all([self.customer, self.category])
        self.db.flush()

        self.phone = Product(
            category_id=self.category.category_id,
            product_name="Phone",
            price=Decimal("100.00"),
            stock_quantity=50,
        )
        self.cable = Product(
            category_id=self.category.category_id,
            product_name="Cable",
            price=Decimal("20.00"),
            stock_quantity=50,
        )
        self.db.add_all([self.phone, self.cable])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def _make_order(self, when, items, status="paid", pay_status="completed"):
        order = Order(
            customer_id=self.customer.customer_id,
            order_date=when,
            order_status=status,
            total_amount=Decimal("0.00"),
        )
        self.db.add(order)
        self.db.flush()

        total = Decimal("0.00")
        for product, qty in items:
            subtotal = (product.price * qty).quantize(CENT)
            product.stock_quantity -= qty
            from app.models.order_item import OrderItem

            self.db.add(
                OrderItem(
                    order_id=order.order_id,
                    product_id=product.product_id,
                    quantity=qty,
                    unit_price=product.price,
                    subtotal=subtotal,
                )
            )
            total += subtotal
        order.total_amount = total.quantize(CENT)

        payment = Payment(
            order_id=order.order_id,
            amount_paid=order.total_amount,
            payment_method="cash",
            payment_status=pay_status,
            payment_date=when,
        )
        self.db.add(payment)
        self.db.flush()

        if pay_status == "completed":
            tax = (order.total_amount * Decimal("0.12")).quantize(CENT)
            self.db.add(
                Revenue(
                    payment_id=payment.payment_id,
                    gross_revenue=order.total_amount,
                    tax_amount=tax,
                    net_revenue=(order.total_amount - tax).quantize(CENT),
                    revenue_date=when.date(),
                )
            )

        self.db.commit()
        return order, payment


class RevenueServiceTests(BaseTestCase):
    def setUp(self):
        super().setUp()
        now = datetime.now(timezone.utc)
        self.jan_order, _ = self._make_order(
            datetime(2026, 1, 10, tzinfo=timezone.utc), [(self.phone, 1)]
        )
        self.current_order, _ = self._make_order(
            now, [(self.phone, 2), (self.cable, 1)]
        )
        self.pending_order, _ = self._make_order(
            now, [(self.cable, 1)], status="pending", pay_status="pending"
        )

    def test_summary_math(self):
        summary = RevenueService.summary(self.db)
        self.assertEqual(summary.total_revenue, Decimal("320.00"))
        self.assertEqual(summary.total_tax, Decimal("38.40"))
        self.assertEqual(summary.total_net_revenue, Decimal("281.60"))
        self.assertEqual(summary.total_paid, Decimal("320.00"))
        self.assertEqual(summary.total_orders, 3)
        self.assertEqual(summary.pending_payments, 1)
        self.assertEqual(summary.monthly_revenue, Decimal("220.00"))

    def test_daily_monthly_yearly(self):
        daily = RevenueService.daily(self.db)
        self.assertEqual(len(daily), 2)
        self.assertEqual(daily[-1].gross_revenue, Decimal("220.00"))

        now = datetime.now(timezone.utc)
        monthly = RevenueService.monthly(self.db)
        labels = [row.label for row in monthly]
        self.assertEqual(labels, ["2026-01", f"{now.year}-{now.month:02d}"])
        self.assertEqual(monthly[-1].gross_revenue, Decimal("220.00"))

        yearly = RevenueService.yearly(self.db)
        self.assertEqual(len(yearly), 1)
        self.assertEqual(yearly[0].gross_revenue, Decimal("320.00"))

    def test_top_products_and_growth(self):
        top = RevenueService.top_selling_products(self.db, limit=5)
        self.assertEqual(top[0].product_name, "Phone")
        self.assertEqual(top[0].total_quantity, 3)

        growth = RevenueService.revenue_growth(self.db)
        self.assertEqual(growth[0].growth_percent, 0.0)
        self.assertGreater(growth[-1].growth_percent, 0.0)

    def test_dashboard_payload(self):
        dashboard = RevenueService.dashboard(self.db)
        self.assertEqual(dashboard.total_revenue, Decimal("320.00"))
        self.assertTrue(dashboard.monthly_revenue_chart)
        self.assertTrue(dashboard.revenue_by_category)

    def test_top_products_and_category_exclude_unpaid_orders(self):
        top = {
            row.product_name: row.total_quantity
            for row in RevenueService.top_selling_products(self.db)
        }
        self.assertEqual(top["Phone"], 3)
        self.assertEqual(top["Cable"], 1)

        categories = {
            row.category_name: row for row in RevenueService.revenue_by_category(self.db)
        }
        electronics = categories["Electronics"]
        self.assertEqual(electronics.total_quantity, 4)
        self.assertEqual(electronics.total_revenue, Decimal("320.00"))


class PaymentLifecycleTests(BaseTestCase):
    def test_completed_payment_creates_revenue_and_marks_paid(self):
        order = Order(
            customer_id=self.customer.customer_id,
            order_status="pending",
            total_amount=Decimal("40.00"),
        )
        self.db.add(order)
        self.db.commit()

        payment = PaymentService.create(
            self.db,
            PaymentCreate(
                order_id=order.order_id,
                amount_paid=Decimal("40.00"),
                payment_method="cash",
                payment_status="completed",
            ),
        )
        revenue = (
            self.db.query(Revenue)
            .filter(Revenue.payment_id == payment.payment_id)
            .first()
        )
        self.assertIsNotNone(revenue)
        self.assertEqual(revenue.gross_revenue, Decimal("40.00"))
        self.assertEqual(revenue.tax_amount, Decimal("4.80"))
        self.assertEqual(self.db.get(Order, order.order_id).order_status, "paid")

    def test_reverting_payment_removes_revenue(self):
        order = Order(
            customer_id=self.customer.customer_id,
            order_status="pending",
            total_amount=Decimal("40.00"),
        )
        self.db.add(order)
        self.db.commit()
        payment = PaymentService.create(
            self.db,
            PaymentCreate(order_id=order.order_id, amount_paid=Decimal("40.00")),
        )

        PaymentService.update(
            self.db, payment.payment_id, PaymentUpdate(payment_status="pending")
        )
        self.assertIsNone(
            self.db.query(Revenue)
            .filter(Revenue.payment_id == payment.payment_id)
            .first()
        )
        self.assertEqual(self.db.get(Order, order.order_id).order_status, "pending")

        PaymentService.update(
            self.db, payment.payment_id, PaymentUpdate(payment_status="completed")
        )
        self.assertIsNotNone(
            self.db.query(Revenue)
            .filter(Revenue.payment_id == payment.payment_id)
            .first()
        )

    def test_duplicate_payment_is_rejected(self):
        order = Order(
            customer_id=self.customer.customer_id,
            order_status="pending",
            total_amount=Decimal("10.00"),
        )
        self.db.add(order)
        self.db.commit()
        PaymentService.create(
            self.db,
            PaymentCreate(order_id=order.order_id, amount_paid=Decimal("10.00")),
        )
        from fastapi import HTTPException

        with self.assertRaises(HTTPException):
            PaymentService.create(
                self.db,
                PaymentCreate(order_id=order.order_id, amount_paid=Decimal("10.00")),
            )


class OrderServiceTests(BaseTestCase):
    def test_create_order_reduces_stock_and_totals(self):
        order = OrderService.create(
            self.db,
            OrderCreate(
                customer_id=self.customer.customer_id,
                items=[OrderItemCreate(product_id=self.phone.product_id, quantity=2)],
            ),
        )
        self.assertEqual(order.total_amount, Decimal("200.00"))
        self.db.refresh(self.phone)
        self.assertEqual(self.phone.stock_quantity, 48)

        OrderService.delete(self.db, order.order_id)
        self.db.refresh(self.phone)
        self.assertEqual(self.phone.stock_quantity, 50)

    def test_insufficient_stock_is_rejected(self):
        from fastapi import HTTPException

        with self.assertRaises(HTTPException):
            OrderService.create(
                self.db,
                OrderCreate(
                    customer_id=self.customer.customer_id,
                    items=[
                        OrderItemCreate(
                            product_id=self.phone.product_id, quantity=9999
                        )
                    ],
                ),
            )


class PaymentDeleteTests(BaseTestCase):
    def test_delete_payment_removes_revenue_and_reverts_order(self):
        order = Order(
            customer_id=self.customer.customer_id,
            order_status="pending",
            total_amount=Decimal("40.00"),
        )
        self.db.add(order)
        self.db.commit()
        payment = PaymentService.create(
            self.db, PaymentCreate(order_id=order.order_id, amount_paid=Decimal("40.00"))
        )
        self.assertIsNotNone(
            self.db.query(Revenue).filter(Revenue.payment_id == payment.payment_id).first()
        )

        PaymentService.delete(self.db, payment.payment_id)

        self.assertIsNone(self.db.get(Payment, payment.payment_id))
        self.assertIsNone(
            self.db.query(Revenue).filter(Revenue.payment_id == payment.payment_id).first()
        )
        self.assertEqual(self.db.get(Order, order.order_id).order_status, "pending")


class PaginationTests(BaseTestCase):
    def test_list_returns_items_and_total(self):
        for index in range(3):
            self.db.add(
                Customer(
                    first_name=f"Extra{index}",
                    last_name="Tester",
                    email=f"extra{index}@example.com",
                )
            )
        self.db.commit()

        items, total = CustomerService.list(self.db, skip=0, limit=2)
        self.assertEqual(total, 4)
        self.assertEqual(len(items), 2)

        items_page2, total_page2 = CustomerService.list(self.db, skip=2, limit=2)
        self.assertEqual(total_page2, 4)
        self.assertEqual(len(items_page2), 2)
        self.assertEqual(
            {c.customer_id for c in items}.isdisjoint({c.customer_id for c in items_page2}),
            True,
        )

    def test_category_list_total(self):
        self.db.add(Category(category_name="Second"))
        self.db.commit()
        items, total = CategoryService.list(self.db, skip=0, limit=1)
        self.assertEqual(total, 2)
        self.assertEqual(len(items), 1)


class AuthTests(BaseTestCase):
    def test_bootstrap_register_forces_admin_role_then_closes(self):
        admin = AuthService.register(
            self.db,
            AdminCreate(
                username="root",
                email="root@example.com",
                password="secret123",
                role="staff",
            ),
        )
        self.assertEqual(admin.role, "admin")

        from fastapi import HTTPException

        with self.assertRaises(HTTPException):
            AuthService.register(
                self.db,
                AdminCreate(
                    username="second", email="second@example.com", password="secret123"
                ),
            )

    def test_refresh_token_roundtrip_and_type_isolation(self):
        admin = AuthService.register(
            self.db,
            AdminCreate(username="root", email="root@example.com", password="secret123"),
        )

        self.assertEqual(decode_access_token(create_access_token(admin.admin_id)), str(admin.admin_id))
        self.assertIsNone(decode_access_token(create_refresh_token(admin.admin_id)))
        self.assertEqual(
            decode_refresh_token(create_refresh_token(admin.admin_id)),
            str(admin.admin_id),
        )
        self.assertIsNone(decode_refresh_token(create_access_token(admin.admin_id)))

        token = AuthService.login(
            self.db, AdminLogin(username="root", password="secret123")
        )
        self.assertIsNotNone(token.refresh_token)
        refreshed = AuthService.refresh(self.db, token.refresh_token)
        self.assertIsNotNone(refreshed.access_token)

    def test_create_admin_with_role(self):
        AuthService.register(
            self.db,
            AdminCreate(username="root", email="root@example.com", password="secret123"),
        )
        staff = AuthService.create_admin(
            self.db,
            AdminCreate(
                username="clerk",
                email="clerk@example.com",
                password="secret123",
                role="staff",
            ),
        )
        self.assertEqual(staff.role, "staff")
        self.assertEqual(len(AuthService.list_admins(self.db)), 2)


class RateLimitTests(unittest.TestCase):
    def test_limiter_blocks_after_max(self):
        from fastapi import HTTPException

        from app.utils.rate_limit import SlidingWindowLimiter

        limiter = SlidingWindowLimiter()
        limiter.check("ip", max_hits=2, window_seconds=60)
        limiter.check("ip", max_hits=2, window_seconds=60)
        with self.assertRaises(HTTPException) as ctx:
            limiter.check("ip", max_hits=2, window_seconds=60)
        self.assertEqual(ctx.exception.status_code, 429)


class ValidationTests(unittest.TestCase):
    def test_rejects_invalid_statuses(self):
        with self.assertRaises(ValidationError):
            ProductCreate(
                category_id=1, product_name="X", price=Decimal("1"), status="bogus"
            )
        with self.assertRaises(ValidationError):
            PaymentCreate(order_id=1, amount_paid=Decimal("1"), payment_status="bogus")
        with self.assertRaises(ValidationError):
            OrderCreate(
                customer_id=1,
                order_status="bogus",
                items=[OrderItemCreate(product_id=1, quantity=1)],
            )


if __name__ == "__main__":
    unittest.main()
