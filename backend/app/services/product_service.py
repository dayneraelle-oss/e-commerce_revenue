from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.product import Product
from app.schemas.product import ProductCreate, ProductUpdate


class ProductService:
    @staticmethod
    def _attach_category_name(product: Product) -> Product:
        product.category_name = product.category.category_name if product.category else None
        return product

    @staticmethod
    def list(
        db: Session,
        skip: int = 0,
        limit: int = 100,
        category_id: int | None = None,
        status_filter: str | None = None,
        search: str | None = None,
    ) -> tuple[list[Product], int]:
        query = db.query(Product)
        if category_id is not None:
            query = query.filter(Product.category_id == category_id)
        if status_filter:
            query = query.filter(Product.status == status_filter)
        if search:
            term = f"%{search.lower()}%"
            query = query.filter(
                or_(
                    Product.product_name.ilike(term),
                    Product.description.ilike(term),
                )
            )
        total = query.count()
        products = (
            query.order_by(Product.product_id.desc()).offset(skip).limit(limit).all()
        )
        return [ProductService._attach_category_name(p) for p in products], total

    @staticmethod
    def get(db: Session, product_id: int) -> Product:
        product = db.get(Product, product_id)
        if not product:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Product not found"
            )
        return ProductService._attach_category_name(product)

    @staticmethod
    def create(db: Session, payload: ProductCreate) -> Product:
        category = db.get(Category, payload.category_id)
        if not category:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Category does not exist"
            )
        product = Product(**payload.model_dump())
        db.add(product)
        db.commit()
        db.refresh(product)
        return ProductService._attach_category_name(product)

    @staticmethod
    def update(db: Session, product_id: int, payload: ProductUpdate) -> Product:
        product = ProductService.get(db, product_id)
        data = payload.model_dump(exclude_unset=True)

        if "category_id" in data:
            category = db.get(Category, data["category_id"])
            if not category:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Category does not exist",
                )

        for field, value in data.items():
            setattr(product, field, value)

        db.commit()
        db.refresh(product)
        return ProductService._attach_category_name(product)

    @staticmethod
    def delete(db: Session, product_id: int) -> None:
        product = ProductService.get(db, product_id)
        db.delete(product)
        db.commit()
