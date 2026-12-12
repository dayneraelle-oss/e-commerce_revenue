from pydantic import BaseModel, ConfigDict, Field


class CategoryBase(BaseModel):
    category_name: str = Field(min_length=1, max_length=120)
    description: str | None = None


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    category_name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None


class CategoryOut(CategoryBase):
    model_config = ConfigDict(from_attributes=True)

    category_id: int
