"""~/.aws/config parsing, token cache, partitions and console destinations."""

import hashlib
import json
import os
import re
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from aws_sessions.config import DEFAULT_PORT, DEV_PORT, HOST
from aws_sessions.destination import build_destination
from aws_sessions.partition import endpoints_for, partition_for_region
from aws_sessions.services import SERVICES
from aws_sessions.sso_config import SsoSessionDef, load_sso_sessions, normalize_start_url, parse_profiles, parse_sso_sessions
from aws_sessions.token_cache import CachedToken, best_token, cache_file, read_candidate_tokens, token_status

REPO = Path(__file__).resolve().parents[2]


class ParseProfilesTest(unittest.TestCase):
    def test_lists_every_profile_with_the_session_account_and_role_of_sso_ones(self):
        text = """
[default]
region = eu-west-1

[sso-session corp]
sso_start_url = https://corp.awsapps.com/start/
sso_region = eu-west-1

[profile app.Admin]
sso_session = corp
sso_account_id = 123456789012
sso_role_name = Admin

[profile old]
sso_start_url = https://legacy.awsapps.com/start#/
sso_account_id = 210987654321
sso_role_name = ReadOnly

[profile keys]
aws_access_key_id = AKIAEXAMPLE

[profile dangling]
sso_session = missing
sso_account_id = 333333333333
sso_role_name = Admin
"""
        self.assertEqual(
            parse_profiles(text),
            [
                {"name": "default"},
                {"name": "app.Admin", "sessionId": "https://corp.awsapps.com/start", "accountId": "123456789012", "roleName": "Admin"},
                {"name": "old", "sessionId": "https://legacy.awsapps.com/start", "accountId": "210987654321", "roleName": "ReadOnly"},
                {"name": "keys"},
                {"name": "dangling", "accountId": "333333333333", "roleName": "Admin"},
            ],
        )


    def test_reads_sections_and_keys_as_the_cli_does(self):
        # Python's configparser, which the CLI uses: text after a header's last ']' is ignored, a key ends at its
        # first '=' or ':', and keys are read in lower case.
        text = """
[sso-session corp]
sso_start_url = https://corp.awsapps.com/start
sso_region = eu-west-1

[profile a]
sso_session = corp
sso_account_id = 111111111111
sso_role_name = ReadOnly

[profile b] # the main one
SSO_SESSION: corp
Sso_Account_Id = 222222222222
sso_role_name=Admin
"""
        self.assertEqual(
            parse_profiles(text),
            [
                {"name": "a", "sessionId": "https://corp.awsapps.com/start", "accountId": "111111111111", "roleName": "ReadOnly"},
                {"name": "b", "sessionId": "https://corp.awsapps.com/start", "accountId": "222222222222", "roleName": "Admin"},
            ],
        )


class ParseSsoSessionsTest(unittest.TestCase):
    def test_reads_an_sso_session_block_referenced_by_a_profile(self):
        text = """
[sso-session corp]
sso_start_url = https://corp.awsapps.com/start/
sso_region = eu-west-1
sso_registration_scopes = sso:account:access

[profile a]
sso_session = corp
sso_account_id = 123456789012
sso_role_name = Admin
"""
        self.assertEqual(
            parse_sso_sessions(text),
            [
                SsoSessionDef(
                    id="https://corp.awsapps.com/start",
                    name="corp",
                    start_url="https://corp.awsapps.com/start/",
                    sso_region="eu-west-1",
                    sso_session_names=["corp"],
                    legacy_start_urls=[],
                    legacy_profiles=[],
                )
            ],
        )

    def test_merges_legacy_profiles_whose_start_urls_differ_only_in_form(self):
        text = """
[profile one]
sso_start_url = https://x.awsapps.com/start
sso_region = us-east-1
[profile two]
sso_start_url = https://x.awsapps.com/start/#/
sso_region = us-east-1
"""
        [s] = parse_sso_sessions(text)
        self.assertEqual(s.id, "https://x.awsapps.com/start")
        self.assertEqual(s.name, "x")
        self.assertEqual(s.legacy_start_urls, ["https://x.awsapps.com/start", "https://x.awsapps.com/start/#/"])
        self.assertEqual(s.legacy_profiles, ["one", "two"])
        self.assertEqual(s.sso_session_names, [])

    def test_merges_an_sso_session_and_a_legacy_profile_with_the_same_url(self):
        text = """
[profile legacy]
sso_start_url = https://corp.awsapps.com/start
sso_region = eu-west-1
[sso-session corp]
sso_start_url = https://corp.awsapps.com/start
sso_region = eu-west-1
"""
        [s] = parse_sso_sessions(text)
        self.assertEqual((s.name, s.sso_session_names, s.legacy_profiles), ("corp", ["corp"], ["legacy"]))

    def test_lists_different_urls_in_order_of_first_appearance(self):
        text = """
[profile b]
sso_start_url = https://b.awsapps.com/start
sso_region = eu-west-3
[sso-session a]
sso_start_url = https://a.awsapps.com/start
sso_region = us-east-1
"""
        self.assertEqual([s.name for s in parse_sso_sessions(text)], ["b", "a"])

    def test_ignores_comments_nested_values_and_non_sso_profiles(self):
        text = """
# a comment
; another comment
[default]
region = eu-west-1
s3 =
  max_concurrent_requests = 10
[profile dangling]
sso_session = missing
[sso-session real]
# sso_start_url = https://commented.awsapps.com/start
sso_start_url = https://real.awsapps.com/start
sso_region = eu-west-1
"""
        self.assertEqual([s.id for s in parse_sso_sessions(text)], ["https://real.awsapps.com/start"])

    def test_normalizes_start_urls(self):
        self.assertEqual(normalize_start_url("  https://x.awsapps.com/start/#/ "), "https://x.awsapps.com/start")
        self.assertEqual(normalize_start_url("https://x.awsapps.com/start#"), "https://x.awsapps.com/start")

    def test_returns_no_sessions_when_the_config_file_does_not_exist(self):
        self.assertEqual(load_sso_sessions("/nonexistent/aws/config"), [])


DEF = SsoSessionDef(
    id="https://x.awsapps.com/start",
    name="corp",
    start_url="https://x.awsapps.com/start",
    sso_region="eu-west-1",
    sso_session_names=["corp"],
    legacy_start_urls=["https://x.awsapps.com/start/#/"],
    legacy_profiles=["legacy"],
)


class TokenCacheTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, key, content):
        with open(cache_file(self.dir, key), "w") as f:
            f.write(content if isinstance(content, str) else json.dumps(content))

    def test_names_files_like_the_cli(self):
        self.assertEqual(cache_file("/c", "corp"), os.path.join("/c", hashlib.sha1(b"corp").hexdigest() + ".json"))

    def test_finds_the_sso_session_token_by_name_and_the_legacy_token_by_raw_url(self):
        self.write("corp", {"accessToken": "session-token", "expiresAt": "2026-12-16T20:00:00Z", "refreshToken": "r"})
        self.write("https://x.awsapps.com/start/#/", {"accessToken": "legacy-token", "expiresAt": "2026-12-16T21:00:00UTC"})
        tokens = read_candidate_tokens(DEF, self.dir)
        self.assertEqual(
            [(t.kind, t.access_token) for t in tokens], [("sso-session", "session-token"), ("legacy", "legacy-token")]
        )
        self.assertEqual(tokens[0].refresh_token, "r")

    def test_ignores_a_cached_token_issued_for_another_start_url(self):
        self.write(
            "corp",
            {
                "accessToken": "other-token",
                "expiresAt": "2026-12-16T21:00:00Z",
                "startUrl": "https://other.awsapps.com/start",
                "region": "eu-west-3",
            },
        )
        self.assertEqual(read_candidate_tokens(DEF, self.dir), [])

    def test_keeps_a_token_whose_start_url_differs_only_in_form_or_records_none(self):
        self.write(
            "corp",
            {"accessToken": "session-token", "expiresAt": "2026-12-16T21:00:00Z", "startUrl": "https://x.awsapps.com/start/#/"},
        )
        self.write("https://x.awsapps.com/start/#/", {"accessToken": "legacy-token", "expiresAt": "2026-12-16T21:00:00Z"})
        self.assertEqual([t.access_token for t in read_candidate_tokens(DEF, self.dir)], ["session-token", "legacy-token"])

    def test_skips_unreadable_or_incomplete_cache_files(self):
        self.write("corp", "{oops")
        self.write("https://x.awsapps.com/start/#/", {"expiresAt": "2026-12-16T20:00:00Z"})
        self.assertEqual(read_candidate_tokens(DEF, self.dir), [])


NOW = datetime(2026, 12, 16, 20, 0, 0, tzinfo=timezone.utc)


def token(access_token, minutes_from_now, refreshable=False):
    extra = {"refresh_token": "r", "client_id": "c", "client_secret": "s"} if refreshable else {}
    return CachedToken(
        file=f"/tmp/{access_token}.json",
        kind="sso-session" if refreshable else "legacy",
        access_token=access_token,
        expires_at=NOW + timedelta(minutes=minutes_from_now),
        raw={},
        **extra,
    )


class BestTokenTest(unittest.TestCase):
    def test_prefers_the_valid_token_that_expires_last(self):
        self.assertEqual(best_token([token("early", 10), token("late", 60)], NOW).access_token, "late")

    def test_prefers_a_refreshable_token_when_none_is_valid(self):
        self.assertEqual(best_token([token("legacy", -5), token("refreshable", -60, True)], NOW).access_token, "refreshable")

    def test_returns_none_without_tokens(self):
        self.assertIsNone(best_token([], NOW))

    def test_reports_status_with_a_javascript_style_time(self):
        self.assertEqual(token_status(None, NOW), {"status": "missing"})
        self.assertEqual(
            token_status(token("t", 60), NOW), {"status": "valid", "expiresAt": "2026-12-16T21:00:00.000Z"}
        )
        self.assertEqual(token_status(token("t", -1), NOW)["status"], "expired")


class PartitionTest(unittest.TestCase):
    def test_maps_regions_to_partitions(self):
        self.assertEqual(partition_for_region("eu-west-1"), "aws")
        self.assertEqual(partition_for_region("cn-north-1"), "aws-cn")
        self.assertEqual(partition_for_region("us-gov-west-1"), "aws-us-gov")

    def test_gives_each_partition_its_endpoints(self):
        self.assertEqual(endpoints_for("aws").regional_console_host("eu-west-3"), "eu-west-3.console.aws.amazon.com")
        self.assertEqual(endpoints_for("aws-cn").federation, "https://signin.amazonaws.cn/federation")
        self.assertEqual(endpoints_for("aws-us-gov").org_region, "us-gov-west-1")
        self.assertEqual(endpoints_for("aws").logout, "https://signin.aws.amazon.com/oauth?Action=logout")


class BuildDestinationTest(unittest.TestCase):
    def test_lands_where_the_web_app_says(self):
        cases = [
            (("aws",), "https://console.aws.amazon.com/console/home"),
            (("aws", "eu-west-3"), "https://eu-west-3.console.aws.amazon.com/console/home?region=eu-west-3"),
            (("aws", "eu-west-1", "ec2"), "https://eu-west-1.console.aws.amazon.com/ec2/home?region=eu-west-1"),
            (("aws", "eu-west-1", "iam"), "https://console.aws.amazon.com/iam/home"),
            (("aws", "eu-west-1", "sagemaker"), "https://eu-west-1.console.aws.amazon.com/sagemaker/home?region=eu-west-1"),
            (
                ("aws", "eu-west-1", "cloudwatch/home#dashboards"),
                "https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#dashboards",
            ),
            (("aws", "eu-west-1", "/ec2/home?x=1"), "https://eu-west-1.console.aws.amazon.com/ec2/home?x=1&region=eu-west-1"),
            (("aws", None, "ec2"), "https://console.aws.amazon.com/ec2/home"),
            (("aws-cn", "cn-north-1", "ec2"), "https://cn-north-1.console.amazonaws.cn/ec2/home?region=cn-north-1"),
        ]
        for args, expected in cases:
            self.assertEqual(build_destination(*args), expected, args)


class ServicesTest(unittest.TestCase):
    def test_matches_the_catalog_of_the_web_app(self):
        source = REPO / "shared" / "services.ts"
        if not source.exists():
            self.skipTest("shared/services.ts is not next to this package")
        entries = re.findall(
            r"\{ id: '([^']+)', label: '([^']+)', path: '([^']+)'(, global: true)? \}", source.read_text()
        )
        self.assertGreater(len(entries), 20)
        self.assertEqual(
            [(s.id, s.label, s.path, s.global_) for s in SERVICES],
            [(i, label, path, bool(g)) for i, label, path, g in entries],
        )


class WebAppAddressesTest(unittest.TestCase):
    def test_the_dev_server_and_the_locked_screen_use_the_server_addresses(self):
        vite = REPO / "vite.config.ts"
        if not vite.exists():
            self.skipTest("vite.config.ts is not next to this package")
        text = vite.read_text()
        self.assertIn(f"const HOST = '{HOST}'", text)
        self.assertIn(f"const DEFAULT_PORT = {DEFAULT_PORT}", text)
        self.assertIn(f"const DEV_PORT = {DEV_PORT}", text)
        self.assertNotIn("server/", text)
        locked = (REPO / "src" / "components" / "LockedScreen.vue").read_text()
        self.assertIn(f"http://{HOST}:{DEFAULT_PORT}/unlock#", locked)
        self.assertIn("aws portal", locked)


if __name__ == "__main__":
    unittest.main()
