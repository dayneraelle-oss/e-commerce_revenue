from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """Envelope returned by list endpoints with pagination metadata."""

    items: list[T]
    total: int
    skip: int
    limit: int
