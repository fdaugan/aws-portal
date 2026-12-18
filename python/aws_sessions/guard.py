"""Request checks: Host (DNS rebinding) on every request; origin, fetch metadata, body type and key on the API."""

from __future__ import annotations

from dataclasses import dataclass

from .secret import secrets_equal


@dataclass(frozen=True)
class Decision:
    action: str  # "allow" | "redirect" | "reject"
    status: int = 0
    code: str = ""
    location: str = ""


ALLOW = Decision("allow")


def _reject(status: int, code: str) -> Decision:
    return Decision("reject", status, code)


def check_host(method: str, url: str, host: str | None, port: int) -> Decision:
    # An absolute-form target (`GET http://host/path`) would be routed without its prefix: refuse it.
    if not url.startswith("/"):
        return _reject(400, "BAD_REQUEST")
    if host == f"127.0.0.1:{port}":
        return ALLOW
    if host == f"localhost:{port}" and method == "GET" and not url.startswith("/api/"):
        return Decision("redirect", location=f"http://127.0.0.1:{port}{url}")
    return _reject(403, "FORBIDDEN_HOST")


def check_api(
    method: str,
    route: str | None,
    origin: str | None,
    sec_fetch_site: str | None,
    content_type: str | None,
    key: str | None,
    *,
    allowed_origins: list[str],
    secret: str,
) -> Decision:
    """`route` is the matched route (None for an unknown API path), never the raw URL, which may be spelled differently."""
    if origin is not None and origin not in allowed_origins:
        return _reject(403, "FORBIDDEN_ORIGIN")
    if sec_fetch_site is not None and sec_fetch_site not in ("same-origin", "none"):
        return _reject(403, "FORBIDDEN_ORIGIN")
    if method == "POST" and not (content_type or "").lower().startswith("application/json"):
        return _reject(415, "UNSUPPORTED_MEDIA_TYPE")
    if route == "/api/unlock":
        return ALLOW
    if not key or not secrets_equal(key, secret):
        return _reject(401, "LOCKED")
    return ALLOW
