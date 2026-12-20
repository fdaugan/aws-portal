"""What each API route asks of AWS, for one SSO session of the AWS config file."""

from __future__ import annotations

import re
import threading
from collections.abc import Callable
from dataclasses import dataclass

from .aws_icons import Fetch, TooLarge, download_aws_icons, is_aws_site_url
from .destination import build_destination
from .errors import AppError
from .federation import OpenUrl, build_login_url, get_signin_token
from .login import is_aws_cli_available, login_command, start_login
from .organizations import describe_management_account_id, find_delegated_admin, walk_ou_paths
from .parallel import parallel_map
from .partition import endpoints_for, partition_for_region
from .portal import get_role_credentials, list_account_roles, list_accounts_with_roles, map_sso_error
from .sso_config import SsoSessionDef, load_profiles, load_sso_sessions
from .token_provider import TokenProvider

MAX_DISCOVERY_CANDIDATES = 5


@dataclass
class GatewayDeps:
    load_sessions: Callable[[], list[SsoSessionDef]]
    tokens: TokenProvider
    sso_for: Callable[[str], object]  # region -> SSO portal client
    org_for: Callable[[dict, str], object]  # (role credentials, partition) -> Organizations client
    sts_for: Callable[[dict, str], object]  # (role credentials, region) -> STS client
    open_url: OpenUrl
    aws_cli_available: Callable[[], bool]
    spawn_login: Callable[[SsoSessionDef], None]
    load_profiles: Callable[[], list[dict]] = lambda: []
    fetch: Fetch = lambda url, max_bytes: _no_network()


def _no_network():
    raise OSError("no network in this build")


def _is_token_error(e: BaseException) -> bool:
    return isinstance(e, AppError) and e.code in ("TOKEN_EXPIRED", "TOKEN_MISSING")


def _aws_call(fn):
    try:
        return fn()
    except Exception as e:
        raise map_sso_error(e) from None


_ASSUMED_ROLE = re.compile(r"^arn:[^:]+:sts::\d{12}:assumed-role/[^/]+/(.+)$")


def assumed_role_session_name(arn: object) -> str | None:
    """IAM Identity Center names the sessions of its roles after the user: arn:…:assumed-role/<role>/<user name>."""
    m = _ASSUMED_ROLE.match(arn) if isinstance(arn, str) else None
    return m.group(1) if m else None


class RealGateway:
    def __init__(self, deps: GatewayDeps):
        self.deps = deps

    def _session(self, session_id: str) -> SsoSessionDef:
        for d in self.deps.load_sessions():
            if d.id == session_id:
                return d
        raise AppError("UNKNOWN_SESSION", f"Unknown SSO session: {session_id}")

    def _context(self, session_id: str):
        """Everything needed to call AWS on behalf of one session."""
        d = self._session(session_id)
        if not d.sso_region:
            raise AppError("AWS_ERROR", f"The SSO session {d.name} has no sso_region in the AWS config file")
        token = self.deps.tokens.get_access_token(d)
        sso = _aws_call(lambda: self.deps.sso_for(d.sso_region))
        return d, token, sso, partition_for_region(d.sso_region)

    def list_sessions(self) -> list[dict]:
        defs = self.deps.load_sessions()
        if not defs:
            return []
        cli = self.deps.aws_cli_available()
        statuses = parallel_map(self.deps.tokens.status, defs, len(defs))
        return [
            {
                "id": d.id,
                "name": d.name,
                "startUrl": d.start_url,
                "ssoRegion": d.sso_region,
                "token": status,
                "canSignIn": cli,
                "loginCommand": login_command(d),
                **({"ssoSession": d.sso_session_names[0]} if d.sso_session_names else {}),
            }
            for d, status in zip(defs, statuses)
        ]

    def list_profiles(self) -> list[dict]:
        return self.deps.load_profiles()

    def start_login(self, session_id: str) -> None:
        self.deps.spawn_login(self._session(session_id))

    def list_accounts(self, session_id: str) -> list[dict]:
        _, token, sso, _ = self._context(session_id)
        return list_accounts_with_roles(sso, token)

    def console_url(self, req: dict) -> dict:
        _, token, sso, partition = self._context(req["sessionId"])
        creds = get_role_credentials(sso, token, req)
        signin_token = get_signin_token(creds, partition, self.deps.open_url)
        destination = build_destination(partition, req.get("region"), req.get("service"))
        url = build_login_url(partition, signin_token, destination)
        # The sign-out endpoint ignores a redirect_uri to the federation endpoint: the browser navigates twice.
        return {"url": url, "logoutUrl": endpoints_for(partition).logout} if req.get("logoutFirst") else {"url": url}

    def credentials(self, req: dict) -> dict:
        _, token, sso, _ = self._context(req["sessionId"])
        return get_role_credentials(sso, token, req)

    def discover_org(self, req: dict) -> dict:
        _, token, sso, partition = self._context(req["sessionId"])
        management = None
        last_error = "no candidate account and role to try"
        for candidate in req.get("candidates", [])[:MAX_DISCOVERY_CANDIDATES]:
            try:
                creds = get_role_credentials(sso, token, candidate)
                management = describe_management_account_id(self.deps.org_for(creds, partition))
                break
            except Exception as e:
                if _is_token_error(e):
                    raise
                last_error = map_sso_error(e).message
        if not management:
            raise AppError("ORG_DISCOVERY_FAILED", f"Could not find the management account: {last_error}")

        # The management account is known from here on: a failed delegated lookup must not lose it.
        def management_only(delegated_error: str | None = None) -> dict:
            result = {"managementAccountId": management, "delegatedIdentityCenterAccountId": management, "delegatedDetected": False}
            if delegated_error:
                result["delegatedError"] = delegated_error
            return result

        try:
            roles = list_account_roles(sso, token, management)
            preferred = req.get("preferredRoleName")
            role = preferred if preferred and preferred in roles else (roles[0] if roles else None)
            if not role:
                return management_only("you have no role in the management account to look it up")
            creds = get_role_credentials(sso, token, {"accountId": management, "roleName": role})
            delegated = _aws_call(lambda: find_delegated_admin(self.deps.org_for(creds, partition)))
        except Exception as e:
            error = map_sso_error(e)
            if _is_token_error(error):
                raise error from None
            return management_only(error.message)
        if not delegated:
            return management_only()
        return {"managementAccountId": management, "delegatedIdentityCenterAccountId": delegated, "delegatedDetected": True}

    def org_paths(self, req: dict, on_progress: Callable[[dict], None] | None = None) -> dict:
        _, token, sso, partition = self._context(req["sessionId"])
        creds = get_role_credentials(sso, token, req)
        return _aws_call(lambda: walk_ou_paths(self.deps.org_for(creds, partition), on_progress))

    def aws_icons(self) -> dict:
        return download_aws_icons(self.deps.fetch)

    def whoami(self, req: dict) -> dict:
        d, token, sso, _ = self._context(req["sessionId"])
        creds = get_role_credentials(sso, token, req)
        identity = _aws_call(lambda: self.deps.sts_for(creds, d.sso_region).get_caller_identity()) or {}
        user_name = assumed_role_session_name(identity.get("Arn"))
        if not user_name:
            raise AppError("AWS_ERROR", "The role did not tell the user name")
        return {"userName": user_name}


def import_botocore() -> None:
    """AWS CLI v2 ships botocore as `awscli.botocore`; importing `awscli` makes it importable as `botocore`.
    Inside the CLI (the plugin) that is already done; under `python -m aws_sessions` it is not."""
    try:
        import botocore  # noqa: F401
    except ImportError:
        import awscli  # noqa: F401


def create_default_deps(config_path: str, cache_dir: str) -> GatewayDeps:
    """Real AWS clients, from the botocore that comes with the AWS CLI."""
    import_botocore()
    import botocore.session
    from botocore import UNSIGNED
    from botocore.config import Config

    from botocore.exceptions import ProfileNotFound

    session = botocore.session.Session()
    # Clients get their region and credentials here; the profile only brings settings such as `ca_bundle`.
    # One named in AWS_PROFILE that does not exist must not break the app: forget it, as if it were unset.
    try:
        session.get_scoped_config()
    except ProfileNotFound:
        session = botocore.session.Session(session_vars={"profile": (None, None, None, None)})
    lock = threading.RLock()  # botocore sessions are not thread-safe; clients are
    retries = {"max_attempts": 8, "mode": "adaptive"}
    unsigned = Config(signature_version=UNSIGNED, retries=retries)
    signed = Config(retries=retries)
    cached: dict[tuple[str, str], object] = {}

    def create(service: str, region: str, config, creds: dict | None = None):
        keys = {}
        if creds:
            keys = {
                "aws_access_key_id": creds["accessKeyId"],
                "aws_secret_access_key": creds["secretAccessKey"],
                "aws_session_token": creds["sessionToken"],
            }
        with lock:
            return session.create_client(service, region_name=region, config=config, **keys)

    def shared(service: str, region: str):
        with lock:
            if (service, region) not in cached:
                cached[(service, region)] = create(service, region, unsigned)
            return cached[(service, region)]

    cli_available: list[bool] = []

    def aws_cli_available() -> bool:
        if not cli_available:
            cli_available.append(is_aws_cli_available())
        return cli_available[0]

    cafile = _ca_bundle(session)
    return GatewayDeps(
        load_sessions=lambda: load_sso_sessions(config_path),
        load_profiles=lambda: load_profiles(config_path),
        tokens=TokenProvider(cache_dir, lambda region: shared("sso-oidc", region)),
        sso_for=lambda region: shared("sso", region),
        org_for=lambda creds, partition: create("organizations", endpoints_for(partition).org_region, signed, creds),
        sts_for=lambda creds, region: create("sts", region, signed, creds),
        open_url=_https_opener(cafile),
        fetch=_https_fetcher(cafile),
        aws_cli_available=aws_cli_available,
        spawn_login=start_login,
    )


def _ca_bundle(session) -> str | None:
    """The certificates botocore itself trusts: AWS_CA_BUNDLE or `ca_bundle`, else the bundle shipped with it.
    The AWS CLI's own Python has no system CA file, so its default TLS settings trust nothing."""
    try:
        configured = session.get_config_variable("ca_bundle")
    except Exception:
        configured = None
    if configured:
        return configured
    try:
        from botocore.httpsession import get_cert_path

        return get_cert_path(True)
    except Exception:
        return None


def _https_opener(cafile: str | None) -> OpenUrl:
    import ssl
    import urllib.error
    import urllib.request

    context = ssl.create_default_context(cafile=cafile)
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context))

    def open_url(url: str) -> tuple[int, bytes]:
        try:
            with opener.open(url, timeout=30) as res:
                return res.status, res.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    return open_url


def _https_fetcher(cafile: str | None) -> Fetch:
    """Like `_https_opener`, for public downloads: at most `max_bytes` of body, then TooLarge; redirects only to
    AWS's sites, over HTTPS."""
    import http.client
    import ssl
    import urllib.error
    import urllib.request

    class AwsSitesOnly(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            if not is_aws_site_url(newurl):
                raise urllib.error.URLError(f"redirected outside AWS's sites, to {newurl}")
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    context = ssl.create_default_context(cafile=cafile)
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context), AwsSitesOnly())

    def fetch(url: str, max_bytes: int) -> tuple[int, bytes]:
        try:
            with opener.open(url, timeout=60) as res:
                body = res.read(max_bytes + 1)
                if len(body) > max_bytes:
                    raise TooLarge()
                return res.status, body
        except urllib.error.HTTPError as e:
            return e.code, b""
        except http.client.HTTPException as e:
            raise OSError(f"{type(e).__name__}: {e}") from None

    return fetch
