"""The gateway: what each API route asks of AWS, and the fake one used with --fake."""

import dataclasses
import unittest
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

from fakes import FakeClient, FakeClientError

from aws_sessions.errors import AppError
from aws_sessions.fake_gateway import FakeGateway
from aws_sessions.gateway import GatewayDeps, RealGateway, assumed_role_session_name
from aws_sessions.sso_config import SsoSessionDef

SESSION = "https://corp.awsapps.com/start"
DEF = SsoSessionDef(id=SESSION, name="corp", start_url=SESSION, sso_region="eu-west-1", sso_session_names=["corp"])


class Tokens:
    def __init__(self, error=None):
        self.error = error

    def get_access_token(self, d):
        if self.error:
            raise self.error
        return "tok"

    def status(self, d):
        return {"status": "valid", "expiresAt": "2026-12-16T20:00:00.000Z", "renewable": True}


class World:
    """Accounts and roles of a fake organization. Credentials name the account and role they were issued for,
    so the fake Organizations clients know who calls them."""

    def __init__(self, roles, denied=(), management=None, delegated=None, sso_error=None):
        self.roles = roles
        self.denied = set(denied)
        self.management = management
        self.delegated = delegated
        self.sso_error = sso_error
        self.get_role_calls = []
        self.org_callers = []
        self.sts_calls = []
        self.logins = []
        self.urls = []

    def _sso(self, handler):
        def operation(**kwargs):
            if self.sso_error:
                raise self.sso_error
            return handler(**kwargs)

        return operation

    def sso(self):
        def get_role_credentials(accountId, roleName, **_):
            self.get_role_calls.append(f"{accountId}/{roleName}")
            return {
                "roleCredentials": {
                    "accessKeyId": f"{accountId}/{roleName}",
                    "secretAccessKey": "SK",
                    "sessionToken": "ST",
                    "expiration": 1797451200000,
                }
            }

        return FakeClient(
            list_accounts=self._sso(
                lambda **_: {"accountList": [{"accountId": i, "accountName": f"acc-{i}"} for i in self.roles]}
            ),
            list_account_roles=self._sso(
                lambda accountId, **_: {"roleList": [{"roleName": r} for r in self.roles.get(accountId, [])]}
            ),
            get_role_credentials=self._sso(get_role_credentials),
        )

    def org_for(self, creds, partition):
        caller = creds["accessKeyId"]
        self.org_callers.append((caller, partition))

        def guarded(handler):
            def operation(**kwargs):
                if caller in self.denied:
                    raise FakeClientError("AccessDeniedException", "denied")
                return handler(**kwargs)

            return operation

        def delegated(**_):
            assert caller.startswith(f"{self.management}/"), caller
            return {"DelegatedAdministrators": [{"Id": self.delegated}] if self.delegated else []}

        return FakeClient(
            describe_organization=guarded(lambda: {"Organization": {"MasterAccountId": self.management}}),
            list_delegated_administrators=guarded(delegated),
        )

    def deps(self, tokens=None, sts_arn=None):
        sso = self.sso()

        def sts_for(creds, region):
            self.sts_calls.append((creds["accessKeyId"], region))
            return FakeClient(get_caller_identity=[{"Arn": sts_arn}])

        def open_url(url):
            self.urls.append(url)
            return 200, b'{"SigninToken": "T"}'

        return GatewayDeps(
            load_sessions=lambda: [DEF],
            tokens=tokens or Tokens(),
            sso_for=lambda region: sso,
            org_for=self.org_for,
            sts_for=sts_for,
            open_url=open_url,
            aws_cli_available=lambda: True,
            spawn_login=self.logins.append,
        )


def gateway(world, **kwargs):
    return RealGateway(world.deps(**kwargs))


class RealGatewayTest(unittest.TestCase):
    def test_lists_sessions_with_token_status_and_sign_in_command(self):
        self.assertEqual(
            gateway(World({})).list_sessions(),
            [
                {
                    "id": SESSION,
                    "name": "corp",
                    "startUrl": SESSION,
                    "ssoRegion": "eu-west-1",
                    "token": {"status": "valid", "expiresAt": "2026-12-16T20:00:00.000Z", "renewable": True},
                    "canSignIn": True,
                    "loginCommand": "aws sso login --sso-session corp",
                    "ssoSession": "corp",
                }
            ],
        )

    def test_lists_the_profiles_of_the_config(self):
        profiles = [{"name": "app.Admin", "sessionId": SESSION, "accountId": "123456789012", "roleName": "Admin"}]
        deps = dataclasses.replace(World({}).deps(), load_profiles=lambda: profiles)
        self.assertEqual(RealGateway(deps).list_profiles(), profiles)

    def test_rejects_an_unknown_session(self):
        with self.assertRaises(AppError) as caught:
            gateway(World({})).list_accounts("https://nope.awsapps.com/start")
        self.assertEqual(caught.exception.code, "UNKNOWN_SESSION")

    def test_reports_a_token_revoked_by_aws_as_token_expired(self):
        with self.assertRaises(AppError) as caught:
            gateway(World({}, sso_error=FakeClientError("UnauthorizedException"))).list_accounts(SESSION)
        self.assertEqual(caught.exception.code, "TOKEN_EXPIRED")

    def test_lists_accounts_with_their_roles(self):
        accounts = gateway(World({"111111111111": ["B", "A"]})).list_accounts(SESSION)
        self.assertEqual(accounts, [{"accountId": "111111111111", "accountName": "acc-111111111111", "roles": ["A", "B"]}])

    def test_starts_the_sign_in_of_the_session(self):
        world = World({})
        gateway(world).start_login(SESSION)
        self.assertEqual(world.logins, [DEF])

    def test_builds_a_federation_url_landing_on_the_requested_region_and_service(self):
        world = World({})
        res = gateway(world).console_url(
            {"sessionId": SESSION, "accountId": "123456789012", "roleName": "Admin", "region": "eu-west-3", "service": "ec2"}
        )
        self.assertEqual(set(res), {"url"})
        query = parse_qs(urlsplit(res["url"]).query)
        self.assertEqual(query["Action"], ["login"])
        self.assertEqual(query["SigninToken"], ["T"])
        self.assertEqual(query["Destination"], ["https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3"])
        self.assertEqual(world.get_role_calls, ["123456789012/Admin"])

    def test_returns_the_plain_login_url_and_a_separate_sign_out_url_when_asked(self):
        res = gateway(World({})).console_url(
            {"sessionId": SESSION, "accountId": "123456789012", "roleName": "Admin", "logoutFirst": True}
        )
        self.assertTrue(res["url"].startswith("https://signin.aws.amazon.com/federation?Action=login&"))
        self.assertEqual(res["logoutUrl"], "https://signin.aws.amazon.com/oauth?Action=logout")

    def test_returns_role_credentials(self):
        creds = gateway(World({})).credentials({"sessionId": SESSION, "accountId": "123456789012", "roleName": "Admin"})
        self.assertEqual(creds["accessKeyId"], "123456789012/Admin")
        self.assertEqual(creds["expiration"], "2026-12-16T20:00:00.000Z")

    def test_discovers_the_management_and_delegated_accounts_skipping_failing_candidates(self):
        world = World(
            {"111111111111": ["AdministratorAccess", "ReadOnlyAccess"]},
            denied={"900000000001/ReadOnly"},
            management="111111111111",
            delegated="222222222222",
        )
        result = gateway(world).discover_org(
            {
                "sessionId": SESSION,
                "candidates": [
                    {"accountId": "900000000001", "roleName": "ReadOnly"},
                    {"accountId": "900000000002", "roleName": "Admin"},
                ],
                "preferredRoleName": "AdministratorAccess",
            }
        )
        self.assertEqual(
            result,
            {"managementAccountId": "111111111111", "delegatedIdentityCenterAccountId": "222222222222", "delegatedDetected": True},
        )
        self.assertEqual(
            world.get_role_calls, ["900000000001/ReadOnly", "900000000002/Admin", "111111111111/AdministratorAccess"]
        )
        self.assertEqual({p for _, p in world.org_callers}, {"aws"})

    def test_falls_back_to_the_management_account_when_nothing_is_delegated(self):
        world = World({"111111111111": ["ReadOnlyAccess"]}, management="111111111111")
        result = gateway(world).discover_org({"sessionId": SESSION, "candidates": [{"accountId": "900000000002", "roleName": "Admin"}]})
        self.assertEqual(
            result,
            {"managementAccountId": "111111111111", "delegatedIdentityCenterAccountId": "111111111111", "delegatedDetected": False},
        )

    def test_keeps_the_management_account_when_its_role_may_not_look_up_the_delegated_administrator(self):
        world = World(
            {"111111111111": ["Billing"]}, denied={"111111111111/Billing"}, management="111111111111", delegated="222222222222"
        )
        result = gateway(world).discover_org({"sessionId": SESSION, "candidates": [{"accountId": "900000000002", "roleName": "Admin"}]})
        self.assertEqual(result["delegatedIdentityCenterAccountId"], "111111111111")
        self.assertFalse(result["delegatedDetected"])
        self.assertIn("AccessDeniedException", result["delegatedError"])

    def test_says_when_there_is_no_role_in_the_management_account(self):
        world = World({}, management="111111111111")
        result = gateway(world).discover_org({"sessionId": SESSION, "candidates": [{"accountId": "900000000002", "roleName": "Admin"}]})
        self.assertIn("no role in the management account", result["delegatedError"])

    def test_tries_at_most_5_candidates_before_giving_up(self):
        candidates = [{"accountId": f"90000000000{i}", "roleName": "R"} for i in range(7)]
        world = World({}, denied={f"{c['accountId']}/R" for c in candidates})
        with self.assertRaises(AppError) as caught:
            gateway(world).discover_org({"sessionId": SESSION, "candidates": candidates})
        self.assertEqual(caught.exception.code, "ORG_DISCOVERY_FAILED")
        self.assertIn("AccessDeniedException", caught.exception.message)
        self.assertEqual(len(world.get_role_calls), 5)

    def test_stops_discovery_at_a_token_error(self):
        world = World({}, sso_error=FakeClientError("UnauthorizedException"))
        with self.assertRaises(AppError) as caught:
            gateway(world).discover_org({"sessionId": SESSION, "candidates": [{"accountId": "900000000002", "roleName": "Admin"}]})
        self.assertEqual(caught.exception.code, "TOKEN_EXPIRED")

    def test_walks_the_organization_with_the_chosen_role(self):
        world = World({})
        world.org_for = lambda creds, partition: FakeClient(
            list_roots=[{"Roots": [{"Id": "r", "Name": "Root"}]}],
            list_accounts_for_parent=[{"Accounts": [{"Id": "111111111111"}]}],
            list_organizational_units_for_parent=[{}],
        )
        progress = []
        paths = gateway(world).org_paths({"sessionId": SESSION, "accountId": "111111111111", "roleName": "Admin"}, progress.append)
        self.assertEqual(paths, {"111111111111": "Root"})
        self.assertEqual(progress, [{"ousRead": 1, "ousLeft": 0, "accounts": 1}])

    def test_maps_organizations_errors_of_the_walk(self):
        world = World({})
        world.org_for = lambda creds, partition: FakeClient(list_roots=[FakeClientError("AccessDeniedException", "no")])
        with self.assertRaises(AppError) as caught:
            gateway(world).org_paths({"sessionId": SESSION, "accountId": "111111111111", "roleName": "Admin"})
        self.assertEqual((caught.exception.code, caught.exception.message), ("AWS_ERROR", "AccessDeniedException: no"))

    def test_names_the_signed_in_user_from_the_session_name_of_the_role_it_opens(self):
        world = World({})
        arn = "arn:aws:sts::111111111111:assumed-role/AWSReservedSSO_Admin_0123456789abcdef/alice@example.com"
        result = gateway(world, sts_arn=arn).whoami({"sessionId": SESSION, "accountId": "111111111111", "roleName": "Admin"})
        self.assertEqual(result, {"userName": "alice@example.com"})
        self.assertEqual(world.sts_calls, [("111111111111/Admin", "eu-west-1")])

    def test_says_it_cannot_name_the_user_when_the_role_is_not_an_assumed_role(self):
        world = World({})
        with self.assertRaises(AppError) as caught:
            gateway(world, sts_arn="arn:aws:iam::111111111111:user/someone").whoami(
                {"sessionId": SESSION, "accountId": "111111111111", "roleName": "Admin"}
            )
        self.assertEqual(caught.exception.code, "AWS_ERROR")

    def test_reads_the_user_name_from_an_assumed_role_arn_only(self):
        self.assertEqual(assumed_role_session_name("arn:aws-cn:sts::111111111111:assumed-role/R/u"), "u")
        self.assertIsNone(assumed_role_session_name(None))


NOW = datetime(2026, 12, 16, 12, 0, 0, tzinfo=timezone.utc)


class FakeGatewayTest(unittest.TestCase):
    def setUp(self):
        self.now = NOW
        self.gw = FakeGateway(now=lambda: self.now)

    def test_offers_a_valid_and_an_expired_session(self):
        sessions = {s["name"]: s for s in self.gw.list_sessions()}
        self.assertEqual(sessions["acme"]["token"]["status"], "valid")
        self.assertTrue(sessions["acme"]["token"]["renewable"])
        self.assertEqual(sessions["legacy-corp"]["token"]["status"], "expired")
        self.assertFalse(sessions["legacy-corp"]["token"]["renewable"])

    def test_names_the_sso_session_and_offers_an_existing_profile(self):
        sessions = {s["name"]: s for s in self.gw.list_sessions()}
        self.assertEqual(sessions["acme"]["ssoSession"], "acme")
        self.assertNotIn("ssoSession", sessions["legacy-corp"])
        self.assertIn({"name": "default"}, self.gw.list_profiles())
        self.assertTrue(any(p.get("accountId") == "222222222222" for p in self.gw.list_profiles()))

    def test_signs_in_three_seconds_after_the_start(self):
        legacy = "https://legacy-corp.awsapps.com/start"
        self.gw.start_login(legacy)
        with self.assertRaises(AppError):
            self.gw.list_accounts(legacy)
        self.now = NOW + timedelta(seconds=3)
        self.assertEqual(len(self.gw.list_accounts(legacy)), 3)

    def test_opens_the_console_destination_without_signing_out(self):
        res = self.gw.console_url(
            {"sessionId": "https://acme.awsapps.com/start", "accountId": "300000000002", "roleName": "AdministratorAccess", "region": "eu-west-3", "service": "ec2", "logoutFirst": True}
        )
        self.assertEqual(res, {"url": "https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3"})

    def test_refuses_a_role_the_account_does_not_have(self):
        with self.assertRaises(AppError) as caught:
            self.gw.credentials({"sessionId": "https://acme.awsapps.com/start", "accountId": "300000000003", "roleName": "AdministratorAccess"})
        self.assertEqual(caught.exception.code, "AWS_ERROR")

    def test_replays_a_breadth_first_walk(self):
        progress = []
        paths = self.gw.org_paths(
            {"sessionId": "https://acme.awsapps.com/start", "accountId": "111111111111", "roleName": "AdministratorAccess"},
            progress.append,
        )
        self.assertEqual(paths["300000000004"], "Root/Prod/Data")
        self.assertEqual(progress[-1], {"ousRead": 5, "ousLeft": 0, "accounts": 14})
        self.assertEqual(
            self.gw.discover_org({"sessionId": "https://acme.awsapps.com/start", "candidates": []}),
            {"managementAccountId": "111111111111", "delegatedIdentityCenterAccountId": "222222222222", "delegatedDetected": True},
        )
        self.assertEqual(
            self.gw.whoami({"sessionId": "https://acme.awsapps.com/start", "accountId": "111111111111", "roleName": "Billing"}),
            {"userName": "jane.doe@acme.example"},
        )


if __name__ == "__main__":
    unittest.main()
