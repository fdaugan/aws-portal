"""Renewal of an sso-session token through SSO-OIDC, written back to the cache as the CLI does."""

from __future__ import annotations

import json
import os
from dataclasses import replace
from datetime import datetime, timedelta

from .timeutil import format_aws_time, parse_aws_time
from .token_cache import CachedToken

REFRESH_WINDOW = timedelta(minutes=5)


def can_refresh(t: CachedToken, now: datetime) -> bool:
    return (
        t.kind == "sso-session"
        and bool(t.refresh_token and t.client_id and t.client_secret)
        and (t.registration_expires_at is None or t.registration_expires_at > now)
    )


def should_refresh(t: CachedToken, now: datetime) -> bool:
    return can_refresh(t, now) and t.expires_at - now < REFRESH_WINDOW


def refresh_cached_token(t: CachedToken, oidc, now: datetime) -> CachedToken:
    """`now` is read before the call, so the new expiry errs on the early side."""
    res = oidc.create_token(
        clientId=t.client_id,
        clientSecret=t.client_secret,
        grantType="refresh_token",
        refreshToken=t.refresh_token,
    )
    access_token = res.get("accessToken") if isinstance(res, dict) else None
    expires_in = res.get("expiresIn") if isinstance(res, dict) else None
    if not isinstance(access_token, str) or not isinstance(expires_in, int) or isinstance(expires_in, bool):
        raise ValueError("SSO-OIDC returned no access token")
    expires_at = format_aws_time(now + timedelta(seconds=expires_in))
    refresh_token = res.get("refreshToken") or t.refresh_token
    raw = {**t.raw, "accessToken": access_token, "expiresAt": expires_at, "refreshToken": refresh_token}
    fd = os.open(t.file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(raw, f, separators=(",", ":"))
    os.chmod(t.file, 0o600)
    return replace(
        t, access_token=access_token, expires_at=parse_aws_time(expires_at), refresh_token=refresh_token, raw=raw
    )
