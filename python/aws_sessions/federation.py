"""Console sign-in through the AWS federation endpoint."""

from __future__ import annotations

import json
from collections.abc import Callable
from urllib.parse import quote

from .errors import AppError
from .partition import endpoints_for

ISSUER = "aws-sessions"

# (status, body) of a GET; raises OSError when the endpoint cannot be reached.
OpenUrl = Callable[[str], "tuple[int, bytes]"]


def _component(value: str) -> str:
    """JavaScript's encodeURIComponent."""
    return quote(value, safe="!~*'()")


def get_signin_token(creds: dict, partition: str, open_url: OpenUrl) -> str:
    """Exchange temporary role credentials for a console sign-in token."""
    session = json.dumps(
        {"sessionId": creds["accessKeyId"], "sessionKey": creds["secretAccessKey"], "sessionToken": creds["sessionToken"]},
        separators=(",", ":"),
    )
    url = f"{endpoints_for(partition).federation}?Action=getSigninToken&Session={_component(session)}"
    try:
        status, body = open_url(url)
    except OSError as e:
        raise AppError("AWS_ERROR", f"Federation endpoint unreachable: {e}") from None
    if not 200 <= status < 300:
        raise AppError("AWS_ERROR", f"Federation endpoint refused the credentials (HTTP {status})")
    try:
        token = json.loads(body).get("SigninToken")
    except (ValueError, AttributeError):
        token = None
    if not isinstance(token, str) or not token:
        raise AppError("AWS_ERROR", "Federation endpoint returned no sign-in token")
    return token


def build_login_url(partition: str, signin_token: str, destination: str) -> str:
    return (
        f"{endpoints_for(partition).federation}?Action=login&Issuer={ISSUER}"
        f"&Destination={_component(destination)}&SigninToken={_component(signin_token)}"
    )
