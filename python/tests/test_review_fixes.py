"""Findings of the review of the Python server, each pinned by a test."""

import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from unittest import mock

from test_app import JSON, ROLE, SECRET, AppTestCase, StubGateway
from test_gateway import World

import aws_sessions
from aws_sessions.app import App, _Handler, make_server
from aws_sessions.child_env import child_env
from aws_sessions.errors import AppError
from aws_sessions.login import start_login
from aws_sessions.parallel import parallel_map
from aws_sessions.portal import list_accounts_with_roles
from aws_sessions.sso_config import load_sso_sessions
from fakes import FakeClient
from test_aws_calls import SESSION_DEF


class PluginLoadingTest(unittest.TestCase):
    """The CLI loads the plugin on every `aws` command: it must never break them."""

    def test_a_command_that_cannot_load_leaves_the_other_commands_working(self):
        table = {}
        with mock.patch.dict(sys.modules, {"aws_sessions.plugin": None}):  # import fails
            aws_sessions._add_command(table, session=None)
        self.assertEqual(table, {})

    def test_adding_the_command_does_not_load_the_server(self):
        commands = types.ModuleType("awscli.customizations.commands")

        class BasicCommand:
            def __init__(self, session):
                self.session = session

        commands.BasicCommand = BasicCommand
        fake = {
            "awscli": types.ModuleType("awscli"),
            "awscli.customizations": types.ModuleType("awscli.customizations"),
            "awscli.customizations.commands": commands,
        }
        with mock.patch.dict(sys.modules, fake):
            for name in ("aws_sessions.plugin", "aws_sessions.cli", "aws_sessions.app", "aws_sessions.gateway"):
                sys.modules.pop(name, None)
            before = set(sys.modules)
            table = {}
            aws_sessions._add_command(table, session="s")
            self.assertEqual(list(table), ["portal"])
            self.assertEqual(table["portal"].NAME, "portal")
            loaded = set(sys.modules) - before
        self.assertLessEqual(loaded, {"aws_sessions.plugin", "aws_sessions.config"})


class ChildEnvTest(unittest.TestCase):
    """The official CLI on Linux points LD_LIBRARY_PATH at its own libraries; programs it starts must not get them."""

    def test_restores_the_library_path_from_before_the_bundle(self):
        env = child_env({"LD_LIBRARY_PATH": "/bundle", "LD_LIBRARY_PATH_ORIG": "/usr/lib", "HOME": "/h"}, frozen=True)
        self.assertEqual((env["LD_LIBRARY_PATH"], env["HOME"]), ("/usr/lib", "/h"))
        self.assertNotIn("LD_LIBRARY_PATH_ORIG", env)

    def test_drops_a_library_path_that_only_the_bundle_set(self):
        self.assertNotIn("LD_LIBRARY_PATH", child_env({"LD_LIBRARY_PATH": "/bundle"}, frozen=True))

    def test_leaves_an_ordinary_python_alone(self):
        self.assertEqual(child_env({"LD_LIBRARY_PATH": "/mine"}, frozen=False), {"LD_LIBRARY_PATH": "/mine"})

    def test_the_sign_in_runs_with_that_environment(self):
        started = []

        class Process:
            def __init__(self, args, **kwargs):
                started.append(kwargs)

            def wait(self):
                return 0

        start_login(SESSION_DEF, popen=Process)
        self.assertIn("env", started[0])


class OddInputTest(AppTestCase):
    def test_an_error_about_a_lone_surrogate_is_still_valid_json(self):
        def unknown(req):
            raise AppError("UNKNOWN_SESSION", f"Unknown SSO session: {req['sessionId']}")

        self.gateway.credentials = unknown
        res = self.post("/api/credentials", {**ROLE, "sessionId": "\ud800"})
        self.assertEqual((res.status, res.json()["code"]), (404, "UNKNOWN_SESSION"))

    def test_the_walk_reports_such_an_error_as_its_last_line(self):
        def unknown(req, on_progress=None):
            raise AppError("UNKNOWN_SESSION", f"Unknown SSO session: {req['sessionId']}")

        self.gateway.org_paths = unknown
        self.assertEqual(self.post("/api/org/paths", {**ROLE, "sessionId": "\ud800"}).lines()[0]["error"]["code"], "UNKNOWN_SESSION")

    def test_deeply_nested_json_is_a_bad_request_not_an_internal_error(self):
        res = self.request("POST", "/api/unlock", JSON, b"[" * 100_000)
        self.assertEqual((res.status, res.json()["code"]), (400, "BAD_REQUEST"))
        self.assertEqual(self.errors, [])

    def test_head_on_an_unknown_page_is_not_found(self):
        self.assertEqual(self.request("HEAD", "/nope").status, 404)


class StaticHeadTest(AppTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.static_dir = self.tmp.name
        with open(os.path.join(self.static_dir, "index.html"), "w") as f:
            f.write("<title>AWS Sessions</title>")
        super().setUp()

    def tearDown(self):
        self.tmp.cleanup()

    def test_head_answers_for_real_files_and_not_for_unknown_paths(self):
        self.assertEqual(self.request("HEAD", "/").status, 200)
        self.assertEqual(self.request("GET", "/unlock").status, 200)
        self.assertEqual(self.request("HEAD", "/unlock").status, 404)


class HttpStrictnessTest(unittest.TestCase):
    def setUp(self):
        self.server = make_server("127.0.0.1", 0, lambda port: App(StubGateway(), port, SECRET, [f"http://127.0.0.1:{port}"]))
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def raw(self, request: bytes, timeout: float = 5) -> bytes:
        with socket.create_connection(("127.0.0.1", self.port), timeout=timeout) as s:
            s.sendall(request)
            data = b""
            while chunk := s.recv(65536):
                data += chunk
        return data

    def post_with(self, length_headers: str) -> bytes:
        host = f"127.0.0.1:{self.port}"
        body = json.dumps({"secret": SECRET}).encode()
        head = f"POST /api/unlock HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/json\r\n{length_headers}Connection: close\r\n\r\n"
        return self.raw(head.encode() + body).split(b"\r\n")[0]

    def test_accepts_a_plain_content_length(self):
        n = len(json.dumps({"secret": SECRET}))
        self.assertEqual(self.post_with(f"Content-Length: {n}\r\n"), b"HTTP/1.1 204 No Content")

    def test_refuses_a_content_length_that_is_not_plain_digits(self):
        n = len(json.dumps({"secret": SECRET}))
        for spelling in (f"+{n}", f"{n // 10}_{n % 10}", f" {n} x"):
            self.assertEqual(self.post_with(f"Content-Length: {spelling}\r\n"), b"HTTP/1.1 400 Bad Request", spelling)

    def test_refuses_two_different_content_lengths(self):
        n = len(json.dumps({"secret": SECRET}))
        self.assertEqual(
            self.post_with(f"Content-Length: {n}\r\nContent-Length: {n + 1}\r\n"), b"HTTP/1.1 400 Bad Request"
        )

    def test_closes_a_connection_that_stays_idle(self):
        self.assertIsNotNone(_Handler.timeout)
        with mock.patch.object(_Handler, "timeout", 0.3):
            started = time.monotonic()
            with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
                self.assertEqual(s.recv(1), b"")  # closed by the server, not by our 5 s timeout
            self.assertLess(time.monotonic() - started, 3)


class GatewayRobustnessTest(unittest.TestCase):
    def test_a_client_that_cannot_be_made_is_an_aws_error(self):
        world = World({})
        deps = world.deps()

        def broken(region):
            raise ValueError("Provided region_name 'eu west' doesn't match a supported format.")

        deps.sso_for = broken
        from aws_sessions.gateway import RealGateway

        with self.assertRaises(AppError) as caught:
            RealGateway(deps).list_accounts("https://corp.awsapps.com/start")
        self.assertEqual(caught.exception.code, "AWS_ERROR")

    def test_a_session_without_a_region_is_an_aws_error(self):
        world = World({})
        deps = world.deps()
        session = deps.load_sessions()[0]
        session.sso_region = ""
        deps.load_sessions = lambda: [session]
        from aws_sessions.gateway import RealGateway

        with self.assertRaises(AppError) as caught:
            RealGateway(deps).list_accounts(session.id)
        self.assertEqual(caught.exception.code, "AWS_ERROR")
        self.assertIn("sso_region", caught.exception.message)


class ConfigEncodingTest(unittest.TestCase):
    def test_reads_a_config_file_with_a_stray_non_utf8_byte(self):
        with tempfile.NamedTemporaryFile("wb", delete=False) as f:
            f.write(b"[profile caf\xe9]\nregion = eu-west-1\n[sso-session corp]\nsso_start_url = https://corp.awsapps.com/start\nsso_region = eu-west-1\n")
        try:
            self.assertEqual([s.name for s in load_sso_sessions(f.name)], ["corp"])
        finally:
            os.unlink(f.name)


if __name__ == "__main__":
    unittest.main()


class ServerTest(unittest.TestCase):
    """A real server on a free port, for what only the HTTP layer can get wrong."""

    def setUp(self):
        self.gateway = StubGateway()
        self.server = make_server("127.0.0.1", 0, lambda port: App(self.gateway, port, SECRET, [f"http://127.0.0.1:{port}"]))
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def raw(self, request: bytes) -> bytes:
        """Sends one request and reads until the server closes the connection."""
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
            s.sendall(request)
            data = b""
            while chunk := s.recv(65536):
                data += chunk
        return data


class Http10Test(ServerTest):
    def test_an_http_1_0_client_gets_the_walk_without_chunked_encoding(self):
        # HTTP/1.0 has no chunked encoding: the answer ends when the connection closes.
        def org_paths(req, on_progress=None):
            on_progress({"ousRead": 1, "ousLeft": 0, "accounts": 1})
            return {"111111111111": "Root"}

        self.gateway.org_paths = org_paths
        body = json.dumps(ROLE).encode()
        data = self.raw(
            b"POST /api/org/paths HTTP/1.0\r\nHost: 127.0.0.1:%d\r\nX-AWS-Sessions-Key: %s\r\n"
            b"Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s" % (self.port, SECRET.encode(), len(body), body)
        )
        head, _, payload = data.partition(b"\r\n\r\n")
        self.assertIn(b" 200 ", head.split(b"\r\n")[0])
        self.assertNotIn(b"transfer-encoding", head.lower())
        self.assertEqual(
            [json.loads(line) for line in payload.decode().strip().split("\n")],
            [{"progress": {"ousRead": 1, "ousLeft": 0, "accounts": 1}}, {"result": {"111111111111": "Root"}}],
        )


class UnusualMethodTest(ServerTest):
    def test_any_method_goes_through_the_host_check(self):
        data = self.raw(b"TRACE / HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n")
        self.assertEqual(data.split(b"\r\n")[0], b"HTTP/1.1 403 Forbidden")
        self.assertIn(b'"FORBIDDEN_HOST"', data)

    def test_with_the_right_host_it_is_not_found(self):
        data = self.raw(b"BREW / HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nConnection: close\r\n\r\n" % self.port)
        self.assertEqual(data.split(b"\r\n")[0], b"HTTP/1.1 404 Not Found")


class SortOrderTest(unittest.TestCase):
    def test_accented_names_sort_with_their_base_letter(self):
        sso = FakeClient(
            list_accounts=[
                {
                    "accountList": [
                        {"accountId": "111111111111", "accountName": "Zeta"},
                        {"accountId": "222222222222", "accountName": "Équipe"},
                        {"accountId": "333333333333", "accountName": "data"},
                    ]
                }
            ],
            list_account_roles=lambda **_: {"roleList": [{"roleName": n} for n in ("Zeta", "Éditeur", "editeur", "Admin")]},
        )
        accounts = list_accounts_with_roles(sso, "tok")
        self.assertEqual([a["accountName"] for a in accounts], ["data", "Équipe", "Zeta"])
        self.assertEqual(accounts[0]["roles"], ["Admin", "editeur", "Éditeur", "Zeta"])


class StopTest(unittest.TestCase):
    def test_stopping_does_not_wait_for_aws_calls_in_progress(self):
        # The process ends while a request is still listing roles (a call that would take a minute).
        script = (
            "import threading, time\n"
            "from fakes import FakeClient\n"
            "from aws_sessions.portal import list_accounts_with_roles\n"
            "sso = FakeClient(list_accounts=[{'accountList': [{'accountId': '111111111111', 'accountName': 'a'}]}],\n"
            "                 list_account_roles=lambda **_: time.sleep(60))\n"
            "threading.Thread(target=list_accounts_with_roles, args=(sso, 'tok'), daemon=True).start()\n"
            "time.sleep(0.3)\n"
        )
        here = os.path.dirname(os.path.abspath(__file__))
        env = dict(os.environ, PYTHONPATH=os.pathsep.join([os.path.dirname(here), here]))
        started = time.monotonic()
        try:
            subprocess.run([sys.executable, "-B", "-c", script], env=env, timeout=15, check=True)
        except subprocess.TimeoutExpired:
            self.fail("the process waited for the call in progress")
        self.assertLess(time.monotonic() - started, 10)


class ParallelMapTest(unittest.TestCase):
    def test_keeps_the_order_and_bounds_the_threads(self):
        running, peak, lock = 0, 0, threading.Lock()

        def work(n):
            nonlocal running, peak
            with lock:
                running += 1
                peak = max(peak, running)
            time.sleep(0.02)
            with lock:
                running -= 1
            return n * 2

        self.assertEqual(parallel_map(work, range(10), 3), [n * 2 for n in range(10)])
        self.assertLessEqual(peak, 3)
        self.assertEqual(parallel_map(work, [], 3), [])
        self.assertEqual(parallel_map(work, range(3), 0), [0, 2, 4])  # at least one thread

    def test_raises_the_error_of_the_first_failing_item(self):
        def work(n):
            if n in (2, 5):
                raise ValueError(n)
            return n

        with self.assertRaises(ValueError) as caught:
            parallel_map(work, range(8), 8)
        self.assertEqual(caught.exception.args, (2,))
