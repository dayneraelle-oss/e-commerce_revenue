from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.category import Category
from app.schemas.category import CategoryCreate, CategoryUpdate


class CategoryService:
    @staticmethod
    def list(db: Session, skip: int = 0, limit: int = 100) -> tuple[list[Category], int]:
        query = db.query(Category)
        total = query.count()
        items = (
            query.order_by(Category.category_id.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )
        return items, total

    @staticmethod
    def get(db: Session, category_id: int) -> Category:
        category = db.get(Category, category_id)
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Category not found"
            )
        return category

    @staticmethod
    def create(db: Session, payload: CategoryCreate) -> Category:
        exists = (
            db.query(Category)
            .filter(Category.category_name == payload.category_name)
            .first()
        )
        if exists:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A category with that name already exists",
            )
        category = Category(**payload.model_dump())
        db.add(category)
        db.commit()
        db.refresh(category)
        return category

    @staticmethod
    def update(db: Session, category_id: int, payload: CategoryUpdate) -> Category:
        category = CategoryService.get(db, category_id)
        data = payload.model_dump(exclude_unset=True)

        if "category_name" in data:
            exists = (
                db.query(Category)
                .filter(
                    Category.category_name == data["category_name"],
                    Category.category_id != category_id,
                )
                .first()
            )
            if exists:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A category with that name already exists",
                )

        for field, value in data.items():
            setattr(category, field, value)

        db.commit()
        db.refresh(category)
        return category

    @staticmethod
    def delete(db: Session, category_id: int) -> None:
        category = CategoryService.get(db, category_id)
        db.delete(category)
        db.commit()
