"""Simple in-memory sliding-window rate limiter for authentication endpoints.

This is intentionally process-local. For multi-worker or multi-instance
deployments use a shared store (Redis) so limits apply across workers.
"""
import time
from threading import Lock

from fastapi import HTTPException, Request, status

from app.config import settings


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, list[float]] = {}
        self._lock = Lock()

    def check(self, key: str, max_hits: int, window_seconds: int) -> None:
        now = time.monotonic()
        with self._lock:
            hits = [t for t in self._hits.get(key, []) if now - t < window_seconds]
            if len(hits) >= max_hits:
                retry_after = max(1, int(window_seconds - (now - hits[0])) + 1)
                self._hits[key] = hits
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many attempts. Please try again later.",
                    headers={"Retry-After": str(retry_after)},
                )
            hits.append(now)
            self._hits[key] = hits

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


login_limiter = SlidingWindowLimiter()


def rate_limit(request: Request) -> None:
    client = request.client.host if request.client else "unknown"
    login_limiter.check(
        client,
        max_hits=settings.LOGIN_RATE_LIMIT_MAX,
        window_seconds=settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    )
