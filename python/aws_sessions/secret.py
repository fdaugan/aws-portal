"""The secret that unlocks the API for a browser."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from collections.abc import Mapping


def default_secret_dir(env: Mapping[str, str] = os.environ) -> str:
    base = env.get("XDG_CONFIG_HOME") or os.path.join(os.path.expanduser("~"), ".config")
    return os.path.join(base, "aws-sessions")


def ensure_secret(directory: str) -> str:
    """Created once (0600 file in a 0700 dir) and reused on later starts, so bookmarks keep working."""
    os.makedirs(directory, mode=0o700, exist_ok=True)
    os.chmod(directory, 0o700)
    path = os.path.join(directory, "secret")
    try:
        with open(path, encoding="utf-8") as f:
            secret = f.read().strip()
    except FileNotFoundError:
        secret = ""
    if len(secret) < 32:
        secret = secrets.token_urlsafe(32)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(secret + "\n")
    os.chmod(path, 0o600)
    return secret


def secrets_equal(a: str, b: str) -> bool:
    """Constant-time comparison that does not leak the length either."""
    digest = lambda s: hashlib.sha256(s.encode("utf-8")).digest()  # noqa: E731
    return hmac.compare_digest(digest(a), digest(b))
