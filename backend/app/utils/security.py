from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

TOKEN_TYPE_ACCESS = "access"
TOKEN_TYPE_REFRESH = "refresh"


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except (ValueError, TypeError):
        return False


def _create_token(
    subject: str | int,
    token_type: str,
    expires_delta: Optional[timedelta] = None,
    default_minutes: int = 0,
) -> str:
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=default_minutes)

    to_encode: dict[str, Any] = {
        "sub": str(subject),
        "type": token_type,
        "exp": expire,
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_access_token(
    subject: str | int, expires_delta: Optional[timedelta] = None
) -> str:
    return _create_token(
        subject,
        TOKEN_TYPE_ACCESS,
        expires_delta=expires_delta,
        default_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
    )


def create_refresh_token(
    subject: str | int, expires_delta: Optional[timedelta] = None
) -> str:
    return _create_token(
        subject,
        TOKEN_TYPE_REFRESH,
        expires_delta=expires_delta,
        default_minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES,
    )


def decode_token(token: str, expected_type: str | None = None) -> Optional[str]:
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
    except JWTError:
        return None

    if expected_type is not None and payload.get("type") != expected_type:
        return None

    return payload.get("sub")


def decode_access_token(token: str) -> Optional[str]:
    return decode_token(token, expected_type=TOKEN_TYPE_ACCESS)


def decode_refresh_token(token: str) -> Optional[str]:
    return decode_token(token, expected_type=TOKEN_TYPE_REFRESH)
