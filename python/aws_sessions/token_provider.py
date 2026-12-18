"""The access token of a session: the best cached one, renewed first when it is about to expire."""

from __future__ import annotations

import threading
from collections.abc import Callable
from datetime import datetime

from .errors import AppError
from .sso_config import SsoSessionDef
from .timeutil import utc_now
from .token_cache import CachedToken, best_token, read_candidate_tokens, token_status
from .token_refresh import can_refresh, refresh_cached_token, should_refresh


class TokenProvider:
    def __init__(self, cache_dir: str, oidc_for: Callable[[str], object], now: Callable[[], datetime] = utc_now):
        self._cache_dir = cache_dir
        self._oidc_for = oidc_for
        self._now = now
        self._locks: dict[str, threading.Lock] = {}
        self._locks_lock = threading.Lock()

    def _lock(self, session_id: str) -> threading.Lock:
        with self._locks_lock:
            return self._locks.setdefault(session_id, threading.Lock())

    def _current(self, d: SsoSessionDef) -> CachedToken | None:
        # One reader per session at a time: a second request waits, then reads the renewed file.
        with self._lock(d.id):
            token = best_token(read_candidate_tokens(d, self._cache_dir), self._now())
            if token is None or not should_refresh(token, self._now()):
                return token
            region = token.raw.get("region") if isinstance(token.raw.get("region"), str) else ""
            try:
                return refresh_cached_token(token, self._oidc_for(region or d.sso_region), self._now())
            except Exception:
                return token  # still usable if not yet expired; callers check expiry

    def get_access_token(self, d: SsoSessionDef) -> str:
        token = self._current(d)
        if token is None:
            raise AppError("TOKEN_MISSING", f"No SSO login found for {d.name}")
        if token.expires_at <= self._now():
            raise AppError("TOKEN_EXPIRED", f"The SSO login for {d.name} has expired")
        return token.access_token

    def status(self, d: SsoSessionDef) -> dict:
        token = self._current(d)
        result = token_status(token, self._now())
        if token is not None:
            result["renewable"] = can_refresh(token, self._now())
        return result
