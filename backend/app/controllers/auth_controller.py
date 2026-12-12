from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.admin import Admin
from app.schemas.admin import (
    AdminCreate,
    AdminLogin,
    AdminOut,
    RefreshRequest,
    Token,
)
from app.services.auth_service import AuthService
from app.utils.dependencies import get_current_admin, require_admin
from app.utils.rate_limit import rate_limit

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=AdminOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit)],
)
def register(payload: AdminCreate, db: Session = Depends(get_db)):
    return AuthService.register(db, payload)


@router.post("/login", response_model=Token, dependencies=[Depends(rate_limit)])
def login(payload: AdminLogin, db: Session = Depends(get_db)):
    return AuthService.login(db, payload)


@router.post("/refresh", response_model=Token, dependencies=[Depends(rate_limit)])
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    return AuthService.refresh(db, payload.refresh_token)


@router.get("/me", response_model=AdminOut)
def current_admin(current: Admin = Depends(get_current_admin)):
    return current


@router.get("/admins", response_model=list[AdminOut])
def list_admins(
    db: Session = Depends(get_db), _: Admin = Depends(require_admin)
):
    return AuthService.list_admins(db)


@router.post(
    "/admins", response_model=AdminOut, status_code=status.HTTP_201_CREATED
)
def create_admin(
    payload: AdminCreate,
    db: Session = Depends(get_db),
    _: Admin = Depends(require_admin),
):
    return AuthService.create_admin(db, payload)
