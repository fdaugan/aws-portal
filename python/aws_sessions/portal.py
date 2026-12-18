"""The SSO portal API: accounts, roles and role credentials, with the CLI's access token."""

from __future__ import annotations

import unicodedata
from datetime import datetime, timezone

from .errors import AppError
from .parallel import parallel_map
from .timeutil import iso_ms


def error_code(e: BaseException) -> tuple[str, str]:
    """Code and message of an AWS error (botocore's ClientError carries them in `response`)."""
    response = getattr(e, "response", None)
    error = response.get("Error") if isinstance(response, dict) else None
    if isinstance(error, dict) and error.get("Code"):
        return str(error["Code"]), str(error.get("Message", ""))
    return type(e).__name__, str(e)


def map_sso_error(e: BaseException) -> AppError:
    """An invalid or revoked token means the user must sign in again."""
    if isinstance(e, AppError):
        return e
    code, message = error_code(e)
    if code == "UnauthorizedException":
        return AppError("TOKEN_EXPIRED", "The SSO login is no longer valid; sign in again")
    return AppError("AWS_ERROR", f"{code}: {message}")


def call(fn, **kwargs):
    try:
        return fn(**kwargs)
    except Exception as e:
        raise map_sso_error(e) from None


def _pages(fn, items_key: str, token_key: str, **kwargs):
    """Every item of a paginated call. The next-page token is only sent when there is one: botocore refuses None."""
    next_token = None
    while True:
        args = dict(kwargs, **({token_key: next_token} if next_token else {}))
        page = call(fn, **args) or {}
        yield from page.get(items_key) or []
        next_token = page.get(token_key)
        if not next_token:
            return


def list_accounts(sso, access_token: str) -> list[dict]:
    accounts = []
    for a in _pages(sso.list_accounts, "accountList", "nextToken", accessToken=access_token, maxResults=100):
        account = {"accountId": a["accountId"], "accountName": a.get("accountName") or a["accountId"]}
        if a.get("emailAddress"):
            account["emailAddress"] = a["emailAddress"]
        accounts.append(account)
    return accounts


def list_account_roles(sso, access_token: str, account_id: str) -> list[str]:
    roles = [
        r["roleName"]
        for r in _pages(
            sso.list_account_roles, "roleList", "nextToken", accessToken=access_token, accountId=account_id, maxResults=100
        )
        if r.get("roleName")
    ]
    return sorted(roles, key=name_key)


def list_accounts_with_roles(sso, access_token: str, concurrency: int = 8) -> list[dict]:
    accounts = list_accounts(sso, access_token)
    if not accounts:
        return []
    roles = parallel_map(lambda a: list_account_roles(sso, access_token, a["accountId"]), accounts, concurrency)
    with_roles = [dict(a, roles=r) for a, r in zip(accounts, roles)]
    return sorted(with_roles, key=lambda a: name_key(a["accountName"]))


def name_key(name: str) -> tuple[str, str, str]:
    """Sorts as people read: case and accents only break ties (`editeur`, `Éditeur`, `Zeta`)."""
    base = "".join(c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c))
    return (base.casefold(), name.casefold(), name)


def get_role_credentials(sso, access_token: str, ref: dict) -> dict:
    res = call(sso.get_role_credentials, accessToken=access_token, accountId=ref["accountId"], roleName=ref["roleName"])
    c = (res or {}).get("roleCredentials") or {}
    if not (c.get("accessKeyId") and c.get("secretAccessKey") and c.get("sessionToken")):
        raise AppError("AWS_ERROR", "GetRoleCredentials returned no credentials")
    expiration = datetime.fromtimestamp(int(c.get("expiration") or 0) / 1000, timezone.utc)
    return {
        "accessKeyId": c["accessKeyId"],
        "secretAccessKey": c["secretAccessKey"],
        "sessionToken": c["sessionToken"],
        "expiration": iso_ms(expiration),
    }
