"""Seed the database with sample e-commerce data.

Usage (run from the backend/ directory):
    python -m scripts.seed
    python -m scripts.seed --reset
"""
import argparse
import sys
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.config import settings  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.connection import SessionLocal, engine  # noqa: E402
from app.models.admin import Admin  # noqa: E402
from app.models.category import Category  # noqa: E402
from app.models.customer import Customer  # noqa: E402
from app.models.order import Order  # noqa: E402
from app.models.order_item import OrderItem  # noqa: E402
from app.models.payment import Payment  # noqa: E402
from app.models.product import Product  # noqa: E402
from app.models.revenue import Revenue  # noqa: E402
from app.utils.security import hash_password  # noqa: E402

CENT = Decimal("0.01")

CUSTOMERS = [
    ("Alice", "Johnson", "alice.johnson@example.com", "555-0101", "101 Maple St, Springfield"),
    ("Bob", "Smith", "bob.smith@example.com", "555-0102", "202 Oak Ave, Springfield"),
    ("Carol", "Williams", "carol.williams@example.com", "555-0103", "303 Pine Rd, Shelbyville"),
    ("David", "Brown", "david.brown@example.com", "555-0104", "404 Cedar Blvd, Ogdenville"),
    ("Emma", "Davis", "emma.davis@example.com", "555-0105", "505 Birch Ln, Capital City"),
]

CATEGORIES = [
    ("Electronics", "Phones, audio, accessories and gadgets"),
    ("Clothing", "Apparel and fashion for everyone"),
    ("Home & Kitchen", "Cookware, utensils and home essentials"),
    ("Books", "Fiction, non-fiction and bestsellers"),
]

# (category_index, name, description, price, stock)
PRODUCTS = [
    (0, "Wireless Headphones", "Over-ear noise cancelling headphones", "89.99", 50),
    (0, "Smartphone Stand", "Adjustable aluminum phone stand", "19.99", 120),
    (0, "Bluetooth Speaker", "Portable waterproof speaker", "49.99", 35),
    (1, "Cotton T-Shirt", "100% organic cotton crew neck", "24.99", 200),
    (1, "Denim Jeans", "Classic fit stretch denim", "59.99", 80),
    (2, "Ceramic Coffee Mug", "12oz microwave safe mug", "14.99", 150),
    (2, "Stainless Steel Pan", "Non-stick 10-inch frying pan", "39.99", 60),
    (3, "Bestseller Novel", "Award winning fiction paperback", "17.99", 100),
]

# Each order: customer_index, order_date, status, payment_method, payment_status,
# items = list of (product_index, quantity)
ORDERS = [
    (0, datetime(2026, 1, 15, 10, 5, tzinfo=timezone.utc), "paid", "credit_card", "completed", [(0, 1), (5, 2)]),
    (1, datetime(2026, 2, 10, 11, 35, tzinfo=timezone.utc), "paid", "paypal", "completed", [(3, 3), (7, 1)]),
    (2, datetime(2026, 3, 5, 9, 20, tzinfo=timezone.utc), "paid", "credit_card", "completed", [(1, 2), (4, 1)]),
    (3, datetime(2026, 4, 20, 14, 50, tzinfo=timezone.utc), "paid", "debit_card", "completed", [(2, 1), (6, 1)]),
    (4, datetime(2026, 5, 12, 16, 5, tzinfo=timezone.utc), "paid", "credit_card", "completed", [(0, 2), (3, 1)]),
    (0, datetime(2026, 6, 18, 12, 15, tzinfo=timezone.utc), "paid", "cash", "completed", [(5, 4), (7, 2)]),
    (1, datetime(2026, 7, 22, 13, 30, tzinfo=timezone.utc), "paid", "paypal", "completed", [(4, 2), (1, 1)]),
    (2, datetime(2026, 8, 14, 10, 45, tzinfo=timezone.utc), "paid", "credit_card", "completed", [(6, 2), (2, 1)]),
    (3, datetime(2026, 9, 30, 15, 10, tzinfo=timezone.utc), "paid", "debit_card", "completed", [(0, 1), (7, 3)]),
    (4, datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc), "pending", "credit_card", "pending", [(0, 1), (6, 2)]),
    (1, datetime(2026, 11, 11, 11, 15, tzinfo=timezone.utc), "paid", "cash", "completed", [(1, 5)]),
]


def reset_tables(db) -> None:
    db.query(Revenue).delete()
    db.query(Payment).delete()
    db.query(OrderItem).delete()
    db.query(Order).delete()
    db.query(Product).delete()
    db.query(Category).delete()
    db.query(Customer).delete()
    db.query(Admin).delete()
    db.commit()


def seed(reset: bool = False) -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if reset:
            reset_tables(db)
            print("Cleared existing data.")

        if db.query(Admin).first():
            print("Database already contains data. Use --reset to reseed.")
            return

        admin = Admin(
            username="admin",
            email="admin@shop.com",
            password_hash=hash_password("admin123"),
        )
        db.add(admin)

        customers = [
            Customer(
                first_name=first,
                last_name=last,
                email=email,
                phone=phone,
                address=address,
            )
            for first, last, email, phone, address in CUSTOMERS
        ]
        db.add_all(customers)

        categories = [
            Category(category_name=name, description=description)
            for name, description in CATEGORIES
        ]
        db.add_all(categories)
        db.flush()

        products = [
            Product(
                category_id=categories[cat_idx].category_id,
                product_name=name,
                description=description,
                price=Decimal(price),
                stock_quantity=stock,
                status="active",
            )
            for cat_idx, name, description, price, stock in PRODUCTS
        ]
        db.add_all(products)
        db.flush()

        for cust_idx, order_dt, status, method, pay_status, items in ORDERS:
            order = Order(
                customer_id=customers[cust_idx].customer_id,
                order_date=order_dt,
                order_status=status,
                total_amount=Decimal("0.00"),
            )
            db.add(order)
            db.flush()

            total = Decimal("0.00")
            for prod_idx, qty in items:
                product = products[prod_idx]
                unit_price = Decimal(product.price)
                subtotal = (unit_price * qty).quantize(CENT)
                product.stock_quantity -= qty
                if product.stock_quantity == 0 and product.status == "active":
                    product.status = "out_of_stock"
                db.add(
                    OrderItem(
                        order_id=order.order_id,
                        product_id=product.product_id,
                        quantity=qty,
                        unit_price=unit_price,
                        subtotal=subtotal,
                    )
                )
                total += subtotal
            order.total_amount = total.quantize(CENT)

            payment = Payment(
                order_id=order.order_id,
                amount_paid=order.total_amount,
                payment_method=method,
                payment_status=pay_status,
                payment_date=order_dt,
            )
            db.add(payment)
            db.flush()

            if pay_status == "completed":
                gross = Decimal(payment.amount_paid)
                tax = (gross * Decimal(str(settings.TAX_RATE))).quantize(CENT)
                net = (gross - tax).quantize(CENT)
                db.add(
                    Revenue(
                        payment_id=payment.payment_id,
                        gross_revenue=gross,
                        tax_amount=tax,
                        net_revenue=net,
                        revenue_date=order_dt.date(),
                    )
                )

        db.commit()
        print("Seed completed successfully.")
        print("Login with username 'admin' / password 'admin123'.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed sample data")
    parser.add_argument("--reset", action="store_true", help="Delete existing data first")
    args = parser.parse_args()
    seed(reset=args.reset)
