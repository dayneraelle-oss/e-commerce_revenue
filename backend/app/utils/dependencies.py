from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.models.admin import Admin
from app.utils.security import decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_PREFIX}/auth/login")


def get_current_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Admin:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    subject = decode_access_token(token)
    if subject is None:
        raise credentials_exception

    try:
        admin_id = int(subject)
    except (TypeError, ValueError):
        raise credentials_exception

    admin = db.get(Admin, admin_id)
    if admin is None:
        raise credentials_exception

    return admin


def require_roles(*roles: str):
    """Dependency factory enforcing that the current admin has one of ``roles``."""

    def dependency(current: Admin = Depends(get_current_admin)) -> Admin:
        if current.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action",
            )
        return current

    return dependency


require_admin = require_roles("admin")
