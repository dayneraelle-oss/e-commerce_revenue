from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

AdminRole = Literal["admin", "staff"]


class AdminBase(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    email: EmailStr


class AdminCreate(AdminBase):
    password: str = Field(min_length=6, max_length=128)
    role: AdminRole = "admin"


class AdminLogin(BaseModel):
    username: str
    password: str


class AdminOut(AdminBase):
    model_config = ConfigDict(from_attributes=True)

    admin_id: int
    role: AdminRole
    created_at: datetime


class Token(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenData(BaseModel):
    admin_id: int | None = None
    username: str | None = None
