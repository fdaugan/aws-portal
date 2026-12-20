"""The HTTP server: access checks, routes, streaming, static files, start-up."""

import http.client
import io
import json
import os
import socket
import tempfile
import threading
import unittest

from aws_sessions.app import App, make_server
from aws_sessions.cli import serve
from aws_sessions.errors import AppError
from fakes import assert_mode

SECRET = "s" * 43
HOST = "127.0.0.1:47820"
KEY = {"x-aws-sessions-key": SECRET}
JSON = {"content-type": "application/json"}
ROLE = {"sessionId": "https://x.awsapps.com/start", "accountId": "111111111111", "roleName": "Admin"}


class StubGateway:
    def __init__(self):
        self.calls = []

    def _record(self, name, *args):
        self.calls.append((name, *args))

    def list_sessions(self):
        self._record("list_sessions")
        return []

    def start_login(self, session_id):
        self._record("start_login", session_id)

    def list_accounts(self, session_id):
        self._record("list_accounts", session_id)
        return []

    def console_url(self, req):
        self._record("console_url", req)
        return {
            "url": "https://signin.aws.amazon.com/federation?Action=login",
            "logoutUrl": "https://signin.aws.amazon.com/oauth?Action=logout",
        }

    def credentials(self, req):
        self._record("credentials", req)
        return {"accessKeyId": "A", "secretAccessKey": "S", "sessionToken": "T", "expiration": "E"}

    def discover_org(self, req):
        self._record("discover_org", req)
        return {"managementAccountId": "1", "delegatedIdentityCenterAccountId": "1", "delegatedDetected": False}

    def org_paths(self, req, on_progress=None):
        self._record("org_paths", req)
        return {}

    def whoami(self, req):
        self._record("whoami", req)
        return {"userName": "alice@example.com"}

    def aws_icons(self):
        self._record("aws_icons")
        return {"source": "s", "icons": {}}

    def list_profiles(self):
        self._record("list_profiles")
        return [{"name": "default"}]


class Result:
    def __init__(self, response):
        self.status = response.status
        self.headers = {k.lower(): v for k, v in response.headers}
        chunks = []
        if response.stream:
            response.stream(chunks.append)
        self.body = response.body + b"".join(chunks)

    def json(self):
        return json.loads(self.body)

    def lines(self):
        return [json.loads(line) for line in self.body.decode().strip().split("\n")]


class AppTestCase(unittest.TestCase):
    static_dir = None

    def setUp(self):
        self.gateway = StubGateway()
        self.errors = []
        self.app = App(
            self.gateway, 47820, SECRET, ["http://127.0.0.1:47820"], static_dir=self.static_dir, log=self.errors.append
        )

    def request(self, method, target, headers=None, body=None):
        headers = {"host": HOST, **(headers or {})}
        raw = json.dumps(body).encode() if isinstance(body, (dict, list)) else (body or b"")
        return Result(self.app.handle(method, target, headers, raw))

    def post(self, target, body, headers=None):
        return self.request("POST", target, {**KEY, **JSON, **(headers or {})}, body)


class ApiAccessTest(AppTestCase):
    def test_refuses_api_calls_without_the_access_key(self):
        res = self.request("GET", "/api/sessions")
        self.assertEqual(res.status, 401)
        self.assertEqual(res.json()["code"], "LOCKED")

    def test_does_not_accept_the_secret_as_a_cookie(self):
        self.assertEqual(self.request("GET", "/api/sessions", {"cookie": f"aws_sessions={SECRET}"}).status, 401)

    def test_refuses_api_routes_reached_through_a_percent_encoded_path_without_the_key(self):
        self.assertEqual(self.request("GET", "/%61pi/sessions").status, 401)
        self.assertEqual(self.request("POST", "/%61%70%69/credentials", JSON, ROLE).status, 401)
        self.assertEqual(self.gateway.calls, [])

    def test_applies_no_store_to_api_routes_whatever_the_path_spelling(self):
        res = self.request("GET", "/%61pi/sessions", KEY)
        self.assertEqual(res.status, 200)
        self.assertEqual(res.headers["cache-control"], "no-store")

    def test_refuses_a_wrong_unlock_secret(self):
        res = self.request("POST", "/api/unlock", JSON, {"secret": "nope"})
        self.assertEqual(res.status, 401)
        self.assertNotIn("set-cookie", res.headers)

    def test_accepts_the_right_unlock_secret_without_setting_a_cookie(self):
        res = self.request("POST", "/api/unlock", JSON, {"secret": SECRET})
        self.assertEqual((res.status, res.body), (204, b""))
        self.assertNotIn("set-cookie", res.headers)

    def test_serves_the_api_with_the_access_key_and_forbids_caching(self):
        res = self.request("GET", "/api/sessions", KEY)
        self.assertEqual((res.status, res.json(), res.headers["cache-control"]), (200, [], "no-store"))
        self.assertTrue(res.headers["content-type"].startswith("application/json"))

    def test_rejects_a_foreign_host_header(self):
        res = self.request("GET", "/api/sessions", {**KEY, "host": "evil.example:47820"})
        self.assertEqual((res.status, res.json()["code"]), (403, "FORBIDDEN_HOST"))

    def test_redirects_localhost_to_the_canonical_origin(self):
        res = self.request("GET", "/", {"host": "localhost:47820"})
        self.assertEqual((res.status, res.headers["location"]), (307, "http://127.0.0.1:47820/"))

    def test_rejects_a_cross_origin_request(self):
        res = self.request("GET", "/api/sessions", {**KEY, "origin": "https://evil.example"})
        self.assertEqual((res.status, res.json()["code"]), (403, "FORBIDDEN_ORIGIN"))

    def test_does_not_answer_a_cors_preflight(self):
        res = self.request("OPTIONS", "/api/console", {"origin": "https://evil.example"})
        self.assertEqual(res.status, 403)
        self.assertFalse(any(name.startswith("access-control-") for name in res.headers))


class ApiRoutesTest(AppTestCase):
    def test_validates_request_bodies(self):
        for body in (
            {**ROLE, "accountId": "abc"},
            {**ROLE, "accountId": "١١١١١١١١١١١١"},  # digits, but not ASCII ones
            {**ROLE, "roleName": ""},
            {**ROLE, "region": "EU WEST"},
            {**ROLE, "logoutFirst": "yes"},
            ["not", "an", "object"],
            b"{oops",
        ):
            res = self.post("/api/console", body)
            self.assertEqual((res.status, res.json()["code"]), (400, "BAD_REQUEST"), body)
        self.assertEqual(self.gateway.calls, [])

    def test_refuses_an_unsupported_body_type(self):
        res = self.post("/api/console", ROLE, {"content-type": "text/plain"})
        self.assertEqual(res.status, 415)

    def test_returns_the_console_url_from_the_gateway(self):
        body = {**ROLE, "region": "eu-west-3", "service": "ec2", "logoutFirst": True}
        res = self.post("/api/console", body)
        self.assertEqual(res.status, 200)
        self.assertEqual(
            res.json(),
            {
                "url": "https://signin.aws.amazon.com/federation?Action=login",
                "logoutUrl": "https://signin.aws.amazon.com/oauth?Action=logout",
            },
        )
        self.assertEqual(self.gateway.calls, [("console_url", body)])

    def test_downloads_the_aws_icons_through_the_gateway(self):
        res = self.post("/api/aws-icons", {})
        self.assertEqual((res.status, res.json()), (200, {"source": "s", "icons": {}}))
        self.assertEqual(self.gateway.calls, [("aws_icons",)])

    def test_lists_the_profiles_of_the_config(self):
        res = self.request("GET", "/api/profiles", KEY)
        self.assertEqual((res.status, res.json()), (200, [{"name": "default"}]))

    def test_accepts_a_long_console_path_and_refuses_a_longer_one(self):
        # A saved link to a dashboard or a filtered list can be long; the limit only keeps bodies sane.
        path = "cloudwatch/home#dashboards/dashboard/" + "x" * 1900
        self.assertEqual(self.post("/api/console", {**ROLE, "service": path}).status, 200)
        res = self.post("/api/console", {**ROLE, "service": path + "x" * 200})
        self.assertEqual((res.status, res.json()["code"]), (400, "BAD_REQUEST"))

    def test_passes_the_session_id_from_the_query_to_list_accounts(self):
        res = self.request("GET", "/api/accounts?sessionId=https%3A%2F%2Fx.awsapps.com%2Fstart", KEY)
        self.assertEqual(res.status, 200)
        self.assertEqual(self.gateway.calls, [("list_accounts", "https://x.awsapps.com/start")])
        self.assertEqual(self.request("GET", "/api/accounts", KEY).status, 400)

    def test_passes_the_other_role_requests_to_the_gateway(self):
        self.assertEqual(self.post("/api/credentials", ROLE).json()["accessKeyId"], "A")
        self.assertEqual(self.post("/api/whoami", ROLE).json(), {"userName": "alice@example.com"})
        discover = {"sessionId": ROLE["sessionId"], "candidates": [{"accountId": "111111111111", "roleName": "R"}], "preferredRoleName": "Admin"}
        self.assertEqual(self.post("/api/org/discover", discover).status, 200)
        self.assertEqual(
            [c[0] for c in self.gateway.calls], ["credentials", "whoami", "discover_org"]
        )
        self.assertEqual(self.gateway.calls[2][1], discover)
        too_many = {**discover, "candidates": discover["candidates"] * 21}
        self.assertEqual(self.post("/api/org/discover", too_many).status, 400)

    def test_maps_application_errors_to_their_status_and_code(self):
        def expired():
            raise AppError("TOKEN_EXPIRED", "expired")

        self.gateway.list_sessions = expired
        res = self.request("GET", "/api/sessions", KEY)
        self.assertEqual((res.status, res.json()), (401, {"code": "TOKEN_EXPIRED", "message": "expired"}))

    def test_hides_unexpected_errors(self):
        def boom():
            raise RuntimeError("boom")

        self.gateway.list_sessions = boom
        res = self.request("GET", "/api/sessions", KEY)
        self.assertEqual((res.status, res.json()), (500, {"code": "INTERNAL", "message": "Internal error"}))
        self.assertNotIn(b"boom", res.body)
        self.assertEqual(self.errors, ["Unexpected error: RuntimeError"])

    def test_starts_a_sign_in(self):
        res = self.post("/api/login", {"sessionId": "https://x.awsapps.com/start"})
        self.assertEqual((res.status, res.json()), (202, {}))
        self.assertEqual(self.gateway.calls, [("start_login", "https://x.awsapps.com/start")])

    def test_answers_unknown_api_paths_with_a_json_404(self):
        res = self.request("GET", "/api/nope", KEY)
        self.assertEqual((res.status, res.json()["code"]), (404, "BAD_REQUEST"))
        self.assertEqual(self.request("GET", "/api/login", KEY).status, 404)


class OrgPathsTest(AppTestCase):
    def test_streams_the_progress_of_the_walk_then_the_ou_paths(self):
        def org_paths(req, on_progress=None):
            on_progress({"ousRead": 1, "ousLeft": 1, "accounts": 1})
            on_progress({"ousRead": 2, "ousLeft": 0, "accounts": 2})
            return {"111111111111": "Root", "222222222222": "Root/Prod"}

        self.gateway.org_paths = org_paths
        res = self.post("/api/org/paths", ROLE)
        self.assertEqual(res.status, 200)
        self.assertEqual(res.headers["content-type"], "application/x-ndjson")
        self.assertEqual(res.headers["cache-control"], "no-store")
        self.assertEqual(
            res.lines(),
            [
                {"progress": {"ousRead": 1, "ousLeft": 1, "accounts": 1}},
                {"progress": {"ousRead": 2, "ousLeft": 0, "accounts": 2}},
                {"result": {"111111111111": "Root", "222222222222": "Root/Prod"}},
            ],
        )

    def test_ends_the_stream_with_the_error_when_the_walk_fails(self):
        def fails(req, on_progress=None):
            raise AppError("TOKEN_EXPIRED", "Sign in again")

        self.gateway.org_paths = fails
        self.assertEqual(self.post("/api/org/paths", ROLE).lines(), [{"error": {"code": "TOKEN_EXPIRED", "message": "Sign in again"}}])

    def test_does_not_reveal_an_unexpected_error(self):
        def fails(req, on_progress=None):
            raise RuntimeError("secret detail")

        self.gateway.org_paths = fails
        res = self.post("/api/org/paths", ROLE)
        self.assertEqual(res.lines(), [{"error": {"code": "INTERNAL", "message": "Internal error"}}])
        self.assertNotIn(b"secret detail", res.body)


class StaticFilesTest(AppTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.static_dir = os.path.join(self.tmp.name, "dist")
        os.makedirs(os.path.join(self.static_dir, "assets"))
        with open(os.path.join(self.static_dir, "index.html"), "w") as f:
            f.write("<!doctype html><title>AWS Sessions</title>")
        with open(os.path.join(self.static_dir, "assets", "app.js"), "w") as f:
            f.write("console.log(1)")
        with open(os.path.join(self.tmp.name, "private.txt"), "w") as f:
            f.write("private")
        super().setUp()

    def tearDown(self):
        self.tmp.cleanup()

    def test_serves_the_app_for_unknown_pages_and_its_files_with_their_type(self):
        for target in ("/", "/unlock"):
            page = self.request("GET", target)
            self.assertEqual(page.status, 200)
            self.assertTrue(page.headers["content-type"].startswith("text/html"))
            self.assertIn(b"AWS Sessions", page.body)
        script = self.request("GET", "/assets/app.js")
        self.assertEqual((script.status, script.body), (200, b"console.log(1)"))
        self.assertTrue(script.headers["content-type"].startswith("text/javascript"))

    def test_never_serves_a_file_outside_the_app(self):
        for target in ("/../private.txt", "/%2e%2e/private.txt", "/assets/%2e%2e/%2e%2e/private.txt", "/%00"):
            res = self.request("GET", target)
            self.assertNotIn(b"private", res.body, target)

    def test_answers_other_methods_with_a_json_404(self):
        res = self.request("POST", "/index.html", JSON, {})
        self.assertEqual((res.status, res.json()["code"]), (404, "BAD_REQUEST"))


class HttpServerTest(unittest.TestCase):
    """Through a real socket: what only the HTTP layer can get wrong."""

    def setUp(self):
        self.gateway = StubGateway()
        self.server = make_server("127.0.0.1", 0, lambda port: App(self.gateway, port, SECRET, [f"http://127.0.0.1:{port}"]))
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def raw(self, request: bytes) -> bytes:
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
            s.sendall(request)
            data = b""
            while chunk := s.recv(65536):
                data += chunk
        return data

    def test_rejects_absolute_form_request_targets(self):
        host = f"127.0.0.1:{self.port}"
        data = self.raw(f"GET http://{host}/api/sessions HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n".encode())
        self.assertEqual(data.split(b"\r\n")[0], b"HTTP/1.1 400 Bad Request")

    def test_streams_the_walk_chunk_by_chunk(self):
        def org_paths(req, on_progress=None):
            on_progress({"ousRead": 1, "ousLeft": 0, "accounts": 1})
            return {"111111111111": "Root"}

        self.gateway.org_paths = org_paths
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("POST", "/api/org/paths", json.dumps(ROLE), {**KEY, **JSON})
        res = conn.getresponse()
        self.assertEqual(res.getheader("transfer-encoding"), "chunked")
        lines = res.read().decode().strip().split("\n")
        self.assertEqual([json.loads(line) for line in lines], [{"progress": {"ousRead": 1, "ousLeft": 0, "accounts": 1}}, {"result": {"111111111111": "Root"}}])
        # The connection stays usable after a streamed answer.
        conn.request("GET", "/api/sessions", headers=KEY)
        self.assertEqual(conn.getresponse().status, 200)
        conn.close()

    def test_refuses_a_body_that_is_too_large(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("POST", "/api/console", b"x" * (1024 * 1024 + 1), {**KEY, **JSON})
        self.assertEqual(conn.getresponse().status, 400)
        conn.close()


class ServeTest(unittest.TestCase):
    def test_prints_the_unlock_link_and_serves_until_stopped(self):
        with tempfile.TemporaryDirectory() as tmp:
            static_dir = os.path.join(tmp, "dist")
            os.makedirs(static_dir)
            with open(os.path.join(static_dir, "index.html"), "w") as f:
                f.write("<title>AWS Sessions</title>")
            out = io.StringIO()
            started = threading.Event()
            servers = []

            def ready(server):
                servers.append(server)
                started.set()

            thread = threading.Thread(
                target=serve,
                kwargs=dict(
                    fake=True,
                    open_browser=False,
                    env={"AWS_SESSIONS_PORT": "0"},
                    out=out,
                    err=io.StringIO(),
                    static_dir=static_dir,
                    secret_dir=os.path.join(tmp, "secret-dir"),
                    on_ready=ready,
                ),
                daemon=True,
            )
            thread.start()
            self.assertTrue(started.wait(5))
            port = servers[0].server_address[1]
            secret_file = os.path.join(tmp, "secret-dir", "secret")
            assert_mode(self, secret_file, 0o600)
            with open(secret_file) as f:
                secret = f.read().strip()
            self.assertEqual(
                out.getvalue().splitlines(),
                [
                    f"AWS Sessions (fake data): http://127.0.0.1:{port}",
                    f"Unlock this browser: http://127.0.0.1:{port}/unlock#{secret}",
                ],
            )
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            conn.request("GET", "/api/sessions", headers={"x-aws-sessions-key": secret})
            names = [s["name"] for s in json.loads(conn.getresponse().read())]
            conn.close()
            self.assertEqual(names, ["acme", "legacy-corp"])
            servers[0].shutdown()
            thread.join(5)
            self.assertFalse(thread.is_alive())

    def test_asks_for_a_build_when_the_web_app_is_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            err = io.StringIO()
            code = serve(open_browser=False, env={}, out=io.StringIO(), err=err, static_dir=os.path.join(tmp, "dist"))
        self.assertEqual(code, 1)
        self.assertIn('npm run build', err.getvalue())


if __name__ == "__main__":
    unittest.main()
