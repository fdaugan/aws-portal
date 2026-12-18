"""The CLI's SSO token cache (~/.aws/sso/cache), read the way the CLI names its files."""

from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass, field
from datetime import datetime

from .sso_config import SsoSessionDef, normalize_start_url
from .timeutil import iso_ms, parse_aws_time


@dataclass
class CachedToken:
    file: str
    kind: str  # "sso-session" | "legacy"
    access_token: str
    expires_at: datetime
    refresh_token: str | None = None
    client_id: str | None = None
    client_secret: str | None = None
    registration_expires_at: datetime | None = None
    raw: dict = field(default_factory=dict)


def default_cache_dir() -> str:
    return os.path.join(os.path.expanduser("~"), ".aws", "sso", "cache")


def cache_file(cache_dir: str, key: str) -> str:
    """Same naming as the AWS CLI: sha1 of the sso-session name, or of the raw legacy start URL."""
    return os.path.join(cache_dir, hashlib.sha1(key.encode("utf-8")).hexdigest() + ".json")


def _read_token_file(path: str, kind: str) -> CachedToken | None:
    try:
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
    except (OSError, ValueError):
        return None  # missing or unreadable: not a usable token
    if not isinstance(raw, dict):
        return None
    expires_at = parse_aws_time(raw.get("expiresAt"))
    if not isinstance(raw.get("accessToken"), str) or expires_at is None:
        return None
    text = lambda v: v if isinstance(v, str) and v else None  # noqa: E731
    return CachedToken(
        file=path,
        kind=kind,
        access_token=raw["accessToken"],
        expires_at=expires_at,
        refresh_token=text(raw.get("refreshToken")),
        client_id=text(raw.get("clientId")),
        client_secret=text(raw.get("clientSecret")),
        registration_expires_at=parse_aws_time(raw.get("registrationExpiresAt")),
        raw=raw,
    )


def _issued_for(t: CachedToken, d: SsoSessionDef) -> bool:
    """A token that records another start URL is not a login for this session, whatever its file name."""
    start_url = t.raw.get("startUrl")
    return not isinstance(start_url, str) or normalize_start_url(start_url) == d.id


def read_candidate_tokens(d: SsoSessionDef, cache_dir: str) -> list[CachedToken]:
    candidates = [_read_token_file(cache_file(cache_dir, n), "sso-session") for n in d.sso_session_names]
    candidates += [_read_token_file(cache_file(cache_dir, u), "legacy") for u in d.legacy_start_urls]
    return [t for t in candidates if t is not None and _issued_for(t, d)]


def _refreshable(t: CachedToken) -> bool:
    return t.kind == "sso-session" and bool(t.refresh_token and t.client_id and t.client_secret)


def _latest(tokens: list[CachedToken]) -> CachedToken | None:
    best = None
    for t in tokens:
        if best is None or t.expires_at > best.expires_at:
            best = t
    return best


def best_token(tokens: list[CachedToken], now: datetime) -> CachedToken | None:
    return (
        _latest([t for t in tokens if t.expires_at > now])
        or _latest([t for t in tokens if _refreshable(t)])
        or _latest(tokens)
    )


def token_status(t: CachedToken | None, now: datetime) -> dict:
    if t is None:
        return {"status": "missing"}
    return {"status": "valid" if t.expires_at > now else "expired", "expiresAt": iso_ms(t.expires_at)}
