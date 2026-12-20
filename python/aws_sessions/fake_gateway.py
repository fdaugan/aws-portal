"""Demo data for UI work without AWS (`--fake`). Never used unless that flag is given."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from datetime import datetime, timedelta

from .destination import build_destination
from .errors import AppError
from .partition import partition_for_region
from .timeutil import iso_ms, utc_now

ADMIN, READ, BILLING = "AdministratorAccess", "ReadOnlyAccess", "Billing"
HOUR = timedelta(hours=1)


def _account(account_id: str, name: str, ou: str, roles: list[str]) -> dict:
    return {"accountId": account_id, "accountName": name, "emailAddress": f"{name}@example.com", "roles": roles, "ou": ou}


ACME_ACCOUNTS = [
    _account("111111111111", "acme-management", "Root", [ADMIN, READ, BILLING]),
    _account("222222222222", "acme-identity", "Root", [ADMIN, READ]),
    _account("300000000001", "shop-prod", "Root/Prod", [ADMIN, READ]),
    _account("300000000002", "api-prod", "Root/Prod", [ADMIN, READ]),
    _account("300000000003", "payments-prod", "Root/Prod", [READ]),
    _account("300000000004", "datalake-prod", "Root/Prod/Data", [ADMIN, READ]),
    _account("300000000005", "analytics-prod", "Root/Prod/Data", [READ]),
    _account("400000000001", "shop-dev", "Root/Dev", [ADMIN]),
    _account("400000000002", "api-dev", "Root/Dev", [ADMIN, READ]),
    _account("400000000003", "payments-dev", "Root/Dev", [ADMIN]),
    _account("400000000004", "datalake-dev", "Root/Dev", [ADMIN, READ]),
    _account("500000000001", "sandbox-alice", "Root/Sandbox", [ADMIN]),
    _account("500000000002", "sandbox-bob", "Root/Sandbox", [ADMIN]),
    _account("500000000003", "sandbox-shared", "Root/Sandbox", [ADMIN, READ]),
]

LEGACY_ACCOUNTS = [
    _account("600000000001", "legacy-main", "Root", [ADMIN, READ]),
    _account("600000000002", "legacy-reporting", "Root", [READ]),
    _account("600000000003", "legacy-archive", "Root", [READ]),
]


class FakeGateway:
    """`step`: pause in seconds per OU of the organization walk, so that its progress can be seen in the demo."""

    def __init__(self, now: Callable[[], datetime] = utc_now, step: float = 0):
        self._now = now
        self._step = step
        self._lock = threading.Lock()
        start = now()
        self._sessions = [
            {
                "info": {
                    "id": "https://acme.awsapps.com/start",
                    "name": "acme",
                    "startUrl": "https://acme.awsapps.com/start",
                    "ssoRegion": "eu-west-1",
                    "canSignIn": True,
                    "loginCommand": "aws sso login --sso-session acme",
                    "ssoSession": "acme",
                },
                "accounts": ACME_ACCOUNTS,
                "valid_until": start + 5 * HOUR,
                "management": "111111111111",
                "delegated": "222222222222",
            },
            {
                "info": {
                    "id": "https://legacy-corp.awsapps.com/start",
                    "name": "legacy-corp",
                    "startUrl": "https://legacy-corp.awsapps.com/start",
                    "ssoRegion": "us-east-1",
                    "canSignIn": True,
                    "loginCommand": "aws sso login --profile legacy-corp",
                },
                "accounts": LEGACY_ACCOUNTS,
                "valid_until": start - HOUR,
                "management": "600000000001",
                "delegated": "600000000001",
            },
        ]
        # Sign-in completes 3 s after it starts, like a user approving in the browser.
        self._pending_logins: dict[str, datetime] = {}

    def _valid_until(self, s: dict) -> datetime:
        with self._lock:
            login_at = self._pending_logins.get(s["info"]["id"])
            if login_at is not None and self._now() >= login_at + timedelta(seconds=3):
                s["valid_until"] = login_at + timedelta(seconds=3) + 8 * HOUR
                del self._pending_logins[s["info"]["id"]]
            return s["valid_until"]

    def _find(self, session_id: str) -> dict:
        s = next((x for x in self._sessions if x["info"]["id"] == session_id), None)
        if s is None:
            raise AppError("UNKNOWN_SESSION", f"Unknown SSO session: {session_id}")
        if self._valid_until(s) <= self._now():
            raise AppError("TOKEN_EXPIRED", f"The SSO login for {s['info']['name']} has expired")
        return s

    @staticmethod
    def _role(s: dict, account_id: str, role_name: str) -> dict:
        account = next((a for a in s["accounts"] if a["accountId"] == account_id), None)
        if account is None or role_name not in account["roles"]:
            raise AppError("AWS_ERROR", "ForbiddenException: No access")
        return account

    def list_sessions(self) -> list[dict]:
        result = []
        for s in self._sessions:
            until = self._valid_until(s)
            token = {
                "status": "valid" if until > self._now() else "expired",
                "expiresAt": iso_ms(until),
                "renewable": "--sso-session" in s["info"]["loginCommand"],
            }
            result.append({**s["info"], "token": token})
        return result

    def list_profiles(self) -> list[dict]:
        # A config with a default profile and one SSO profile already set up, as the CLI profile dialog expects.
        return [
            {"name": "default"},
            {"name": "acme-identity", "sessionId": "https://acme.awsapps.com/start", "accountId": "222222222222", "roleName": "ReadOnlyAccess"},
        ]

    def start_login(self, session_id: str) -> None:
        if not any(s["info"]["id"] == session_id for s in self._sessions):
            raise AppError("UNKNOWN_SESSION", "Unknown SSO session")
        with self._lock:
            self._pending_logins[session_id] = self._now()

    def list_accounts(self, session_id: str) -> list[dict]:
        return [{k: v for k, v in a.items() if k != "ou"} for a in self._find(session_id)["accounts"]]

    def console_url(self, req: dict) -> dict:
        s = self._find(req["sessionId"])
        self._role(s, req["accountId"], req["roleName"])
        # No sign-out step: fake mode must not sign the browser out of a real console session.
        return {"url": build_destination(partition_for_region(s["info"]["ssoRegion"]), req.get("region"), req.get("service"))}

    def credentials(self, req: dict) -> dict:
        self._role(self._find(req["sessionId"]), req["accountId"], req["roleName"])
        return {
            "accessKeyId": "ASIAFAKEEXAMPLE",
            "secretAccessKey": "fakeSecretAccessKeyEXAMPLE",
            "sessionToken": "fakeSessionTokenEXAMPLE",
            "expiration": iso_ms(self._now() + HOUR),
        }

    def discover_org(self, req: dict) -> dict:
        s = self._find(req["sessionId"])
        return {
            "managementAccountId": s["management"],
            "delegatedIdentityCenterAccountId": s["delegated"],
            "delegatedDetected": s["delegated"] != s["management"],
        }

    def aws_icons(self) -> dict:
        """Made-up icons, a colored square per name: no network call, and no AWS artwork."""
        colors = {
            "Arch_Amazon-Simple-Storage-Service_16.svg": "#7AA116",
            "Arch_Amazon-CloudWatch_16.svg": "#E7157B",
            "Arch_Amazon-DynamoDB_16.svg": "#C925D1",
            "Arch_AWS-Lambda_16.svg": "#ED7100",
            "Arch-Category_Storage_16.svg": "#3F8624",
        }
        return {
            "source": "Icon-package_fake",
            "icons": {
                name: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">'
                f'<rect width="16" height="16" rx="2" fill="{color}"/></svg>'
                for name, color in colors.items()
            },
        }

    def whoami(self, req: dict) -> dict:
        s = self._find(req["sessionId"])
        self._role(s, req["accountId"], req["roleName"])
        return {"userName": f"jane.doe@{s['info']['name']}.example"}

    def org_paths(self, req: dict, on_progress: Callable[[dict], None] | None = None) -> dict:
        s = self._find(req["sessionId"])
        self._role(s, req["accountId"], req["roleName"])
        # Replay a breadth-first walk: every OU of every path, the shallow ones first.
        ous: list[str] = []
        for a in s["accounts"]:
            parts = a["ou"].split("/")
            for i in range(len(parts)):
                ou = "/".join(parts[: i + 1])
                if ou not in ous:
                    ous.append(ou)
        ous.sort(key=lambda ou: (ou.count("/"), ou))
        accounts = 0
        for i, ou in enumerate(ous):
            if self._step:
                time.sleep(self._step)
            accounts += sum(1 for a in s["accounts"] if a["ou"] == ou)
            if on_progress:
                on_progress({"ousRead": i + 1, "ousLeft": len(ous) - i - 1, "accounts": accounts})
        return {a["accountId"]: a["ou"] for a in s["accounts"]}
