"""Import every ORM model so they register on Base.metadata.

Importing this package (``import app.models``) is enough to make all tables
discoverable for ``Base.metadata.create_all`` and Alembic autogenerate.
"""
from app.models.admin import Admin  # noqa: F401
from app.models.category import Category  # noqa: F401
from app.models.customer import Customer  # noqa: F401
from app.models.order import Order  # noqa: F401
from app.models.order_item import OrderItem  # noqa: F401
from app.models.payment import Payment  # noqa: F401
from app.models.product import Product  # noqa: F401
from app.models.revenue import Revenue  # noqa: F401

__all__ = [
    "Admin",
    "Category",
    "Customer",
    "Order",
    "OrderItem",
    "Payment",
    "Product",
    "Revenue",
]
