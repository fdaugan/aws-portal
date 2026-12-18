"""Token renewal, SSO portal, federation sign-in, `aws sso login`, Organizations."""

import json
import os
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

from fakes import FakeClient, FakeClientError, assert_mode

from aws_sessions.errors import AppError
from aws_sessions.federation import build_login_url, get_signin_token
from aws_sessions.login import is_aws_cli_available, login_args, login_command, start_login
from aws_sessions.organizations import describe_management_account_id, find_delegated_admin, walk_ou_paths
from aws_sessions.portal import get_role_credentials, list_account_roles, list_accounts_with_roles, map_sso_error
from aws_sessions.sso_config import SsoSessionDef
from aws_sessions.token_cache import cache_file
from aws_sessions.token_provider import TokenProvider

NOW = datetime(2026, 12, 16, 12, 0, 0, tzinfo=timezone.utc)


def iso(minutes_from_now: float) -> str:
    return (NOW + timedelta(minutes=minutes_from_now)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


SESSION_DEF = SsoSessionDef(
    id="https://corp.awsapps.com/start",
    name="corp",
    start_url="https://corp.awsapps.com/start",
    sso_region="eu-west-1",
    sso_session_names=["corp"],
)
LEGACY_DEF = SsoSessionDef(
    id="https://legacy.awsapps.com/start",
    name="legacy",
    start_url="https://legacy.awsapps.com/start",
    sso_region="eu-west-1",
    legacy_start_urls=["https://legacy.awsapps.com/start"],
    legacy_profiles=["old"],
)


class TokenProviderTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name
        self.oidc = FakeClient(create_token=[])
        self.regions = []

    def tearDown(self):
        self.tmp.cleanup()

    def provider(self):
        def oidc_for(region):
            self.regions.append(region)
            return self.oidc

        return TokenProvider(self.dir, oidc_for, now=lambda: NOW)

    def write_session_token(self, minutes_from_now):
        path = cache_file(self.dir, "corp")
        with open(path, "w") as f:
            json.dump(
                {
                    "startUrl": "https://corp.awsapps.com/start",
                    "region": "eu-west-3",
                    "accessToken": "old",
                    "expiresAt": iso(minutes_from_now),
                    "clientId": "client",
                    "clientSecret": "secret",
                    "registrationExpiresAt": iso(60 * 24 * 30),
                    "refreshToken": "r1",
                },
                f,
            )
        os.chmod(path, 0o644)

    def test_returns_a_valid_token_without_refreshing(self):
        self.write_session_token(60)
        self.assertEqual(self.provider().get_access_token(SESSION_DEF), "old")
        self.assertEqual(self.oidc.calls, [])

    def test_reports_token_expired_for_an_expired_legacy_token(self):
        with open(cache_file(self.dir, "https://legacy.awsapps.com/start"), "w") as f:
            json.dump({"accessToken": "x", "expiresAt": iso(-1)}, f)
        with self.assertRaises(AppError) as caught:
            self.provider().get_access_token(LEGACY_DEF)
        self.assertEqual(caught.exception.code, "TOKEN_EXPIRED")

    def test_reports_token_missing_when_no_cache_file_exists(self):
        with self.assertRaises(AppError) as caught:
            self.provider().get_access_token(SESSION_DEF)
        self.assertEqual(caught.exception.code, "TOKEN_MISSING")

    def test_refreshes_a_token_close_to_expiry_and_writes_it_back_like_the_cli(self):
        self.write_session_token(2)
        self.oidc.handlers["create_token"] = [{"accessToken": "new", "expiresIn": 3600, "refreshToken": "r2"}]

        self.assertEqual(self.provider().get_access_token(SESSION_DEF), "new")

        self.assertEqual(
            self.oidc.called("create_token"),
            [{"clientId": "client", "clientSecret": "secret", "grantType": "refresh_token", "refreshToken": "r1"}],
        )
        self.assertEqual(self.regions, ["eu-west-3"])  # the region the token records
        with open(cache_file(self.dir, "corp")) as f:
            written = json.load(f)
        self.assertEqual(written["accessToken"], "new")
        self.assertEqual(written["refreshToken"], "r2")
        self.assertEqual(written["expiresAt"], "2026-12-16T13:00:00Z")
        self.assertEqual(written["startUrl"], "https://corp.awsapps.com/start")
        assert_mode(self, cache_file(self.dir, "corp"), 0o600)

    def test_refreshes_only_once_for_concurrent_requests(self):
        self.write_session_token(2)

        def slow_create_token(**_):
            time.sleep(0.05)
            return {"accessToken": "new", "expiresIn": 3600}

        self.oidc.handlers["create_token"] = slow_create_token
        provider = self.provider()
        results = []
        threads = [threading.Thread(target=lambda: results.append(provider.get_access_token(SESSION_DEF))) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(results, ["new", "new"])
        self.assertEqual(len(self.oidc.called("create_token")), 1)

    def test_keeps_using_a_still_valid_token_when_the_refresh_fails(self):
        self.write_session_token(2)
        self.oidc.handlers["create_token"] = [OSError("network down")]
        self.assertEqual(self.provider().get_access_token(SESSION_DEF), "old")

    def test_reports_status_after_attempting_a_refresh(self):
        self.write_session_token(-10)
        self.oidc.handlers["create_token"] = [{"accessToken": "new", "expiresIn": 3600}]
        self.assertEqual(
            self.provider().status(SESSION_DEF),
            {"status": "valid", "expiresAt": "2026-12-16T13:00:00.000Z", "renewable": True},
        )

    def test_says_a_legacy_sign_in_cannot_renew_itself(self):
        with open(cache_file(self.dir, "https://legacy.awsapps.com/start"), "w") as f:
            json.dump({"accessToken": "legacy", "expiresAt": iso(60)}, f)
        status = self.provider().status(LEGACY_DEF)
        self.assertEqual((status["status"], status["renewable"]), ("valid", False))


class PortalTest(unittest.TestCase):
    def test_maps_a_revoked_token_to_token_expired(self):
        self.assertEqual(map_sso_error(FakeClientError("UnauthorizedException")).code, "TOKEN_EXPIRED")
        other = map_sso_error(FakeClientError("ForbiddenException", "No access"))
        self.assertEqual((other.code, other.message), ("AWS_ERROR", "ForbiddenException: No access"))
        self.assertEqual(map_sso_error(OSError("down")).message, "OSError: down")
        same = AppError("TOKEN_MISSING", "x")
        self.assertIs(map_sso_error(same), same)

    def test_lists_accounts_with_their_roles_across_pages_sorted_by_name(self):
        sso = FakeClient(
            list_accounts=[
                {"accountList": [{"accountId": "2", "accountName": "beta", "emailAddress": "b@x"}], "nextToken": "n"},
                {"accountList": [{"accountId": "1", "accountName": "Alpha"}, {"accountId": "3"}]},
            ],
            list_account_roles=lambda accountId, **_: {
                "roleList": [{"roleName": "Read"}, {"roleName": "Admin"}] if accountId == "1" else [{"roleName": "X"}]
            },
        )
        accounts = list_accounts_with_roles(sso, "tok")
        self.assertEqual(
            accounts,
            [
                {"accountId": "3", "accountName": "3", "roles": ["X"]},
                {"accountId": "1", "accountName": "Alpha", "roles": ["Admin", "Read"]},
                {"accountId": "2", "accountName": "beta", "emailAddress": "b@x", "roles": ["X"]},
            ],
        )
        first, second = sso.called("list_accounts")
        self.assertEqual(first, {"accessToken": "tok", "maxResults": 100})  # no nextToken=None: botocore refuses it
        self.assertEqual(second["nextToken"], "n")

    def test_follows_role_pages(self):
        sso = FakeClient(list_account_roles=[{"roleList": [{"roleName": "B"}], "nextToken": "n"}, {"roleList": [{"roleName": "a"}]}])
        self.assertEqual(list_account_roles(sso, "tok", "1"), ["a", "B"])

    def test_returns_role_credentials_with_a_javascript_style_expiration(self):
        sso = FakeClient(
            get_role_credentials=[
                {
                    "roleCredentials": {
                        "accessKeyId": "A",
                        "secretAccessKey": "S",
                        "sessionToken": "T",
                        "expiration": 1797508800000,
                    }
                }
            ]
        )
        creds = get_role_credentials(sso, "tok", {"accountId": "1", "roleName": "Admin"})
        self.assertEqual(
            creds,
            {"accessKeyId": "A", "secretAccessKey": "S", "sessionToken": "T", "expiration": "2026-12-17T12:00:00.000Z"},
        )
        self.assertEqual(sso.called("get_role_credentials"), [{"accessToken": "tok", "accountId": "1", "roleName": "Admin"}])

    def test_refuses_empty_credentials(self):
        sso = FakeClient(get_role_credentials=[{"roleCredentials": {}}])
        with self.assertRaises(AppError) as caught:
            get_role_credentials(sso, "tok", {"accountId": "1", "roleName": "Admin"})
        self.assertEqual(caught.exception.code, "AWS_ERROR")


CREDS = {"accessKeyId": "A", "secretAccessKey": "S", "sessionToken": "T+/=", "expiration": "E"}


class FederationTest(unittest.TestCase):
    def test_exchanges_credentials_for_a_sign_in_token(self):
        urls = []

        def open_url(url):
            urls.append(url)
            return 200, b'{"SigninToken": "tok"}'

        self.assertEqual(get_signin_token(CREDS, "aws", open_url), "tok")
        parts = urlsplit(urls[0])
        self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", "https://signin.aws.amazon.com/federation")
        query = parse_qs(parts.query)
        self.assertEqual(query["Action"], ["getSigninToken"])
        self.assertEqual(json.loads(query["Session"][0]), {"sessionId": "A", "sessionKey": "S", "sessionToken": "T+/="})

    def test_reports_a_refusal_an_outage_and_a_missing_token(self):
        cases = [
            (lambda url: (400, b"no"), "HTTP 400"),
            (lambda url: (200, b"{}"), "no sign-in token"),
            (lambda url: (200, b"not json"), "no sign-in token"),
        ]

        def down(url):
            raise OSError("unreachable")

        cases.append((down, "unreachable"))
        for open_url, expected in cases:
            with self.assertRaises(AppError) as caught:
                get_signin_token(CREDS, "aws", open_url)
            self.assertEqual(caught.exception.code, "AWS_ERROR")
            self.assertIn(expected, caught.exception.message)

    def test_builds_the_login_url_with_encoded_destination_and_token(self):
        url = build_login_url("aws", "a+b/c=", "https://eu-west-1.console.aws.amazon.com/ec2/home?region=eu-west-1")
        self.assertEqual(
            url,
            "https://signin.aws.amazon.com/federation?Action=login&Issuer=aws-sessions"
            "&Destination=https%3A%2F%2Feu-west-1.console.aws.amazon.com%2Fec2%2Fhome%3Fregion%3Deu-west-1"
            "&SigninToken=a%2Bb%2Fc%3D",
        )


class LoginTest(unittest.TestCase):
    def test_signs_in_with_the_sso_session_or_else_the_first_legacy_profile(self):
        self.assertEqual(login_args(SESSION_DEF), ["sso", "login", "--sso-session", "corp"])
        self.assertEqual(login_command(LEGACY_DEF), "aws sso login --profile old")

    def test_starts_the_cli_detached_and_without_a_terminal(self):
        started = []

        class Process:
            def __init__(self, args, **kwargs):
                started.append((args, kwargs))

            def wait(self):
                return 0

        start_login(SESSION_DEF, popen=Process)
        args, kwargs = started[0]
        self.assertEqual(args, ["aws", "sso", "login", "--sso-session", "corp"])
        self.assertTrue(kwargs["start_new_session"])

    def test_says_when_the_cli_cannot_run(self):
        def missing(*args, **kwargs):
            raise FileNotFoundError(2, "No such file or directory")

        with self.assertRaises(AppError) as caught:
            start_login(SESSION_DEF, popen=missing)
        self.assertEqual(caught.exception.code, "LOGIN_UNAVAILABLE")
        self.assertFalse(is_aws_cli_available(run=missing))


class OrganizationsTest(unittest.TestCase):
    def test_reads_the_management_account(self):
        org = FakeClient(describe_organization=[{"Organization": {"MasterAccountId": "111111111111"}}])
        self.assertEqual(describe_management_account_id(org), "111111111111")

    def test_finds_the_identity_center_delegated_administrator_across_pages(self):
        org = FakeClient(
            list_delegated_administrators=[{"DelegatedAdministrators": [], "NextToken": "n"}, {"DelegatedAdministrators": [{"Id": "2"}]}]
        )
        self.assertEqual(find_delegated_admin(org), "2")
        first, second = org.called("list_delegated_administrators")
        self.assertEqual(first, {"ServicePrincipal": "sso.amazonaws.com"})
        self.assertEqual(second["NextToken"], "n")
        self.assertIsNone(find_delegated_admin(FakeClient(list_delegated_administrators=[{}])))

    def test_walks_the_tree_breadth_first_and_reports_progress(self):
        children = {"r": [{"Id": "ou-a", "Name": "Prod"}, {"Id": "ou-b", "Name": "Dev"}], "ou-a": [{"Id": "ou-c", "Name": "Data"}]}
        accounts = {"r": [{"Id": "1"}], "ou-a": [{"Id": "2"}], "ou-c": [{"Id": "3"}], "ou-b": [{"Id": "4"}]}
        org = FakeClient(
            list_roots=[{"Roots": [{"Id": "r", "Name": "Root"}]}],
            list_accounts_for_parent=lambda ParentId, **_: {"Accounts": accounts.get(ParentId, [])},
            list_organizational_units_for_parent=lambda ParentId, **_: {"OrganizationalUnits": children.get(ParentId, [])},
        )
        progress = []
        paths = walk_ou_paths(org, progress.append)
        self.assertEqual(paths, {"1": "Root", "2": "Root/Prod", "4": "Root/Dev", "3": "Root/Prod/Data"})
        self.assertEqual(
            progress,
            [
                {"ousRead": 1, "ousLeft": 2, "accounts": 1},
                {"ousRead": 2, "ousLeft": 2, "accounts": 2},
                {"ousRead": 3, "ousLeft": 1, "accounts": 3},
                {"ousRead": 4, "ousLeft": 0, "accounts": 4},
            ],
        )

    def test_returns_nothing_without_a_root(self):
        self.assertEqual(walk_ou_paths(FakeClient(list_roots=[{"Roots": []}])), {})


if __name__ == "__main__":
    unittest.main()
