"""Errors, guard, secret file, AWS time formats."""

import os
import tempfile
import unittest
from datetime import datetime, timezone

from aws_sessions.errors import AppError
from aws_sessions.guard import Decision, check_api, check_host
from aws_sessions.secret import default_secret_dir, ensure_secret, secrets_equal
from aws_sessions.timeutil import format_aws_time, iso_ms, parse_aws_time
from fakes import assert_mode

SECRET = "s" * 43
OPTIONS = {"allowed_origins": ["http://127.0.0.1:47820"], "secret": SECRET}


class AppErrorTest(unittest.TestCase):
    def test_carries_code_status_and_message(self):
        e = AppError("TOKEN_EXPIRED", "expired")
        self.assertEqual((e.code, e.status, e.message), ("TOKEN_EXPIRED", 401, "expired"))
        self.assertEqual(AppError("LOGIN_UNAVAILABLE", "x").status, 409)
        self.assertEqual(AppError("AWS_ERROR", "x").status, 502)


class CheckHostTest(unittest.TestCase):
    def check(self, method="GET", url="/api/sessions", host="127.0.0.1:47820"):
        return check_host(method, url, host, 47820)

    def test_allows_the_canonical_host(self):
        self.assertEqual(self.check(), Decision("allow"))

    def test_rejects_an_unexpected_host(self):
        self.assertEqual(self.check(host="evil.example:47820"), Decision("reject", 403, "FORBIDDEN_HOST"))
        self.assertEqual(self.check(host=None), Decision("reject", 403, "FORBIDDEN_HOST"))

    def test_redirects_localhost_page_loads_to_the_canonical_origin(self):
        self.assertEqual(
            self.check(host="localhost:47820", url="/?x=1"),
            Decision("redirect", location="http://127.0.0.1:47820/?x=1"),
        )

    def test_does_not_redirect_api_calls_made_on_localhost(self):
        self.assertEqual(self.check(host="localhost:47820"), Decision("reject", 403, "FORBIDDEN_HOST"))

    def test_rejects_absolute_form_request_targets(self):
        self.assertEqual(
            self.check(url="http://127.0.0.1:47820/api/sessions"), Decision("reject", 400, "BAD_REQUEST")
        )


class CheckApiTest(unittest.TestCase):
    def check(self, method="GET", route="/api/sessions", origin=None, sec_fetch_site=None, content_type=None, key=SECRET):
        return check_api(method, route, origin, sec_fetch_site, content_type, key, **OPTIONS)

    def test_rejects_api_calls_from_another_origin(self):
        self.assertEqual(
            self.check("POST", "/api/console", origin="https://evil.example", content_type="application/json"),
            Decision("reject", 403, "FORBIDDEN_ORIGIN"),
        )

    def test_rejects_cross_site_and_same_site_fetch_metadata(self):
        for site in ("cross-site", "same-site"):
            self.assertEqual(self.check(sec_fetch_site=site), Decision("reject", 403, "FORBIDDEN_ORIGIN"))

    def test_accepts_same_origin_and_user_initiated_requests(self):
        self.assertEqual(self.check(sec_fetch_site="same-origin", origin="http://127.0.0.1:47820"), Decision("allow"))
        self.assertEqual(self.check(sec_fetch_site="none"), Decision("allow"))

    def test_requires_json_bodies_on_post(self):
        for content_type in ("text/plain", None):
            self.assertEqual(
                self.check("POST", "/api/console", content_type=content_type),
                Decision("reject", 415, "UNSUPPORTED_MEDIA_TYPE"),
            )

    def test_requires_the_access_key(self):
        self.assertEqual(self.check(key=None), Decision("reject", 401, "LOCKED"))
        self.assertEqual(self.check(key="wrong"), Decision("reject", 401, "LOCKED"))

    def test_requires_the_access_key_on_unknown_api_paths(self):
        self.assertEqual(self.check(route=None, key=None), Decision("reject", 401, "LOCKED"))

    def test_lets_the_unlock_call_through_without_the_access_key(self):
        self.assertEqual(
            self.check("POST", "/api/unlock", key=None, content_type="application/json; charset=utf-8"),
            Decision("allow"),
        )


class SecretTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "aws-sessions")

    def tearDown(self):
        self.tmp.cleanup()

    def test_creates_a_secret_in_a_private_file_and_reuses_it(self):
        first = ensure_secret(self.dir)
        self.assertGreaterEqual(len(first), 43)
        assert_mode(self, self.dir, 0o700)
        assert_mode(self, os.path.join(self.dir, "secret"), 0o600)
        self.assertEqual(ensure_secret(self.dir), first)

    def test_reads_a_secret_written_by_the_node_server(self):
        os.makedirs(self.dir)
        with open(os.path.join(self.dir, "secret"), "w") as f:
            f.write("a" * 43 + "\n")
        os.chmod(os.path.join(self.dir, "secret"), 0o644)
        self.assertEqual(ensure_secret(self.dir), "a" * 43)
        assert_mode(self, os.path.join(self.dir, "secret"), 0o600)

    def test_replaces_a_secret_that_is_too_short(self):
        os.makedirs(self.dir)
        with open(os.path.join(self.dir, "secret"), "w") as f:
            f.write("short\n")
        self.assertNotEqual(ensure_secret(self.dir), "short")

    def test_follows_xdg_config_home(self):
        self.assertEqual(default_secret_dir({"XDG_CONFIG_HOME": "/x"}), os.path.join("/x", "aws-sessions"))
        self.assertTrue(default_secret_dir({}).endswith(os.path.join(".config", "aws-sessions")))

    def test_compares_secrets(self):
        self.assertTrue(secrets_equal("abc", "abc"))
        self.assertFalse(secrets_equal("abc", "abd"))
        self.assertFalse(secrets_equal("abc", "abcd"))


INSTANT = datetime(2026, 12, 16, 20, 0, 0, tzinfo=timezone.utc)


class AwsTimeTest(unittest.TestCase):
    def test_parses_the_formats_aws_tools_write(self):
        for value in (
            "2026-12-16T20:00:00Z",
            "2026-12-16T20:00:00UTC",
            "2026-12-16T20:00:00.000Z",
            "2026-12-16T20:00:00+00:00",
            "2026-12-16T21:00:00+01:00",
        ):
            self.assertEqual(parse_aws_time(value), INSTANT, value)

    def test_rejects_what_is_not_a_time(self):
        for value in ("soon", 42, None, "2026-13-16T20:00:00Z"):
            self.assertIsNone(parse_aws_time(value), value)

    def test_formats_like_the_cli_and_like_javascript(self):
        moment = datetime(2026, 12, 16, 20, 0, 0, 123456, tzinfo=timezone.utc)
        self.assertEqual(format_aws_time(moment), "2026-12-16T20:00:00Z")
        self.assertEqual(iso_ms(moment), "2026-12-16T20:00:00.123Z")


if __name__ == "__main__":
    unittest.main()
