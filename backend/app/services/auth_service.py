from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.config import settings
from app.models.admin import Admin
from app.schemas.admin import AdminCreate, AdminLogin, Token
from app.utils.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)


class AuthService:
    @staticmethod
    def get_by_username(db: Session, username: str) -> Admin | None:
        return db.query(Admin).filter(Admin.username == username).first()

    @staticmethod
    def _ensure_unique(db: Session, username: str, email: str) -> None:
        exists = (
            db.query(Admin)
            .filter(or_(Admin.username == username, Admin.email == email))
            .first()
        )
        if exists:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An admin with that username or email already exists",
            )

    @staticmethod
    def register(db: Session, payload: AdminCreate) -> Admin:
        # Only allow self-service bootstrap of the very first administrator.
        # After that, account creation is restricted to admins.
        if db.query(Admin).first() is not None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Registration is closed. An administrator must create "
                    "additional accounts."
                ),
            )

        AuthService._ensure_unique(db, payload.username, payload.email)

        admin = Admin(
            username=payload.username,
            email=payload.email,
            password_hash=hash_password(payload.password),
            role="admin",
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        return admin

    @staticmethod
    def create_admin(db: Session, payload: AdminCreate) -> Admin:
        AuthService._ensure_unique(db, payload.username, payload.email)
        admin = Admin(
            username=payload.username,
            email=payload.email,
            password_hash=hash_password(payload.password),
            role=payload.role,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        return admin

    @staticmethod
    def list_admins(db: Session) -> list[Admin]:
        return db.query(Admin).order_by(Admin.admin_id).all()

    @staticmethod
    def _issue_tokens(admin: Admin) -> Token:
        return Token(
            access_token=create_access_token(admin.admin_id),
            refresh_token=create_refresh_token(admin.admin_id),
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        )

    @staticmethod
    def login(db: Session, payload: AdminLogin) -> Token:
        admin = (
            db.query(Admin)
            .filter(
                or_(Admin.username == payload.username, Admin.email == payload.username)
            )
            .first()
        )
        if not admin or not verify_password(payload.password, admin.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password",
                headers={"WWW-Authenticate": "Bearer"},
            )

        return AuthService._issue_tokens(admin)

    @staticmethod
    def refresh(db: Session, refresh_token: str) -> Token:
        invalid = HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

        subject = decode_refresh_token(refresh_token)
        if subject is None:
            raise invalid
        try:
            admin_id = int(subject)
        except (TypeError, ValueError):
            raise invalid

        admin = db.get(Admin, admin_id)
        if admin is None:
            raise invalid

        # Rotate: issue a brand new access + refresh pair.
        return AuthService._issue_tokens(admin)
