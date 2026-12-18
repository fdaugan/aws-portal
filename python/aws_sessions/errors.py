"""Errors whose code and message are safe to return to the browser."""

from __future__ import annotations

STATUS_BY_CODE = {
    "LOCKED": 401,
    "FORBIDDEN_HOST": 403,
    "FORBIDDEN_ORIGIN": 403,
    "UNSUPPORTED_MEDIA_TYPE": 415,
    "BAD_REQUEST": 400,
    "UNKNOWN_SESSION": 404,
    "TOKEN_MISSING": 401,
    "TOKEN_EXPIRED": 401,
    "LOGIN_UNAVAILABLE": 409,
    "ORG_DISCOVERY_FAILED": 422,
    "AWS_ERROR": 502,
    "INTERNAL": 500,
}


class AppError(Exception):
    """An error whose code and message are safe to return to the browser."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = STATUS_BY_CODE[code]

    def body(self) -> dict:
        return {"code": self.code, "message": self.message}
