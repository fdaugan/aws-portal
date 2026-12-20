"""The local HTTP server: the web app's files and its API, for the one browser that holds the secret."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import socketserver
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

from .errors import AppError
from .guard import check_api, check_host
from .secret import secrets_equal

ACCESS_KEY_HEADER = "x-aws-sessions-key"
MAX_BODY = 1024 * 1024
DRAIN_LIMIT = 8 * MAX_BODY

Write = Callable[[bytes], None]


@dataclass
class Response:
    status: int
    headers: list[tuple[str, str]] = field(default_factory=list)
    body: bytes = b""
    stream: Callable[[Write], None] | None = None  # writes the body piece by piece instead


def _dumps(value) -> bytes:
    # ASCII with escapes: any string, even one holding a lone surrogate from a request, encodes.
    return json.dumps(value, separators=(",", ":")).encode("ascii")


def json_response(status: int, value) -> Response:
    return Response(status, [("Content-Type", "application/json; charset=utf-8")], _dumps(value))


def _not_found() -> Response:
    return json_response(404, {"code": "BAD_REQUEST", "message": "Not found"})


INTERNAL = {"code": "INTERNAL", "message": "Internal error"}


class BadRequest(Exception):
    pass


# Request validation.
_ACCOUNT_ID = re.compile(r"[0-9]{12}", re.ASCII)
_REGION = re.compile(r"[a-z0-9-]+", re.ASCII)


def _text(obj: dict, name: str, *, max_len: int, min_len: int = 1, pattern=None) -> str | None:
    """The string at `name`, None when absent; BadRequest when it breaks the rules."""
    if name not in obj:
        return None
    value = obj[name]
    if not isinstance(value, str) or not min_len <= len(value) <= max_len or (pattern and not pattern.fullmatch(value)):
        raise BadRequest(f"body/{name} is not valid")
    return value


def _required(obj: dict, name: str, **rules) -> str:
    value = _text(obj, name, **rules)
    if value is None:
        raise BadRequest(f"body must have required property '{name}'")
    return value


def _session_id(obj: dict) -> str:
    return _required(obj, "sessionId", max_len=2048)


def _role_ref(obj: dict) -> dict:
    return {
        "accountId": _required(obj, "accountId", max_len=12, pattern=_ACCOUNT_ID),
        "roleName": _required(obj, "roleName", max_len=128),
    }


def _role_request(body: dict) -> dict:
    return {"sessionId": _session_id(body), **_role_ref(body)}


def _console_request(body: dict) -> dict:
    req = _role_request(body)
    region = _text(body, "region", max_len=32, pattern=_REGION)
    # A saved console page (a dashboard, a filtered list) can have a long path.
    service = _text(body, "service", max_len=2000, min_len=0)
    if region is not None:
        req["region"] = region
    if service is not None:
        req["service"] = service
    if "logoutFirst" in body:
        if not isinstance(body["logoutFirst"], bool):
            raise BadRequest("body/logoutFirst must be boolean")
        req["logoutFirst"] = body["logoutFirst"]
    return req


def _discover_request(body: dict) -> dict:
    candidates = body.get("candidates")
    if not isinstance(candidates, list) or len(candidates) > 20 or not all(isinstance(c, dict) for c in candidates):
        raise BadRequest("body/candidates is not valid")
    req = {"sessionId": _session_id(body), "candidates": [_role_ref(c) for c in candidates]}
    preferred = _text(body, "preferredRoleName", max_len=128)
    if preferred is not None:
        req["preferredRoleName"] = preferred
    return req


def _json_object(body: bytes) -> dict:
    try:
        value = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError, RecursionError):
        raise BadRequest("Body is not valid JSON") from None
    if not isinstance(value, dict):
        raise BadRequest("body must be object")
    return value


_CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".eot": "application/vnd.ms-fontobject",
    ".txt": "text/plain; charset=utf-8",
}


class App:
    def __init__(
        self,
        gateway,
        port: int,
        secret: str,
        allowed_origins: list[str],
        static_dir: str | None = None,
        log: Callable[[str], None] = lambda message: print(message, file=sys.stderr),
    ):
        self.gateway = gateway
        self.port = port
        self.secret = secret
        self.allowed_origins = allowed_origins
        self.static_dir = os.path.realpath(static_dir) if static_dir else None
        self.log = log
        g = gateway
        # (method, route) -> handler(query, body) -> Response
        self.routes: dict[tuple[str, str], Callable[[dict, bytes], Response]] = {
            ("GET", "/api/sessions"): lambda q, b: json_response(200, g.list_sessions()),
            ("POST", "/api/login"): self._login,
            ("GET", "/api/accounts"): self._accounts,
            ("POST", "/api/console"): lambda q, b: json_response(200, g.console_url(_console_request(_json_object(b)))),
            ("POST", "/api/credentials"): lambda q, b: json_response(200, g.credentials(_role_request(_json_object(b)))),
            ("POST", "/api/org/discover"): lambda q, b: json_response(200, g.discover_org(_discover_request(_json_object(b)))),
            ("POST", "/api/whoami"): lambda q, b: json_response(200, g.whoami(_role_request(_json_object(b)))),
            ("POST", "/api/org/paths"): self._org_paths,
            ("GET", "/api/profiles"): lambda q, b: json_response(200, g.list_profiles()),
            ("POST", "/api/aws-icons"): lambda q, b: json_response(200, g.aws_icons()),
            ("POST", "/api/unlock"): self._unlock,
        }

    def handle(self, method: str, target: str, headers: dict[str, str], body: bytes = b"") -> Response:
        """`headers`: lower-case names, first value of each."""
        decision = check_host(method, target, headers.get("host"), self.port)
        if decision.action == "redirect":
            return Response(307, [("Location", decision.location)])
        if decision.action == "reject":
            return json_response(decision.status, {"code": decision.code, "message": "Request refused"})
        parts = urlsplit(target)
        path = unquote(parts.path)
        # The API's checks follow the decoded path, so `/%61pi/...` gets them too.
        if path.startswith("/api/"):
            response = self._api(method, path, parts.query, headers, body)
            response.headers.append(("Cache-Control", "no-store"))
            return response
        return self._static(method, path)

    def _api(self, method: str, path: str, query: str, headers: dict[str, str], body: bytes) -> Response:
        route = path if (method, path) in self.routes else None
        decision = check_api(
            method,
            route,
            headers.get("origin"),
            headers.get("sec-fetch-site"),
            headers.get("content-type"),
            headers.get(ACCESS_KEY_HEADER),
            allowed_origins=self.allowed_origins,
            secret=self.secret,
        )
        if decision.action != "allow":
            return json_response(decision.status, {"code": decision.code, "message": "Request refused"})
        if route is None:
            return _not_found()
        try:
            return self.routes[(method, route)](parse_qs(query), body)
        except BadRequest as e:
            return json_response(400, {"code": "BAD_REQUEST", "message": str(e)})
        except AppError as e:
            return json_response(e.status, e.body())
        except Exception as e:
            self.log(f"Unexpected error: {type(e).__name__}")
            return json_response(500, INTERNAL)

    def _login(self, query: dict, body: bytes) -> Response:
        self.gateway.start_login(_session_id(_json_object(body)))
        return json_response(202, {})

    def _accounts(self, query: dict, body: bytes) -> Response:
        values = query.get("sessionId") or []
        session_id = _session_id({"sessionId": values[0]} if values else {})
        return json_response(200, self.gateway.list_accounts(session_id))

    def _unlock(self, query: dict, body: bytes) -> Response:
        secret = _required(_json_object(body), "secret", max_len=256, min_len=0)
        if not secrets_equal(secret, self.secret):
            raise AppError("LOCKED", "Wrong unlock link")
        return Response(204)

    def _org_paths(self, query: dict, body: bytes) -> Response:
        """A long walk: its progress, then its result or error, are streamed one JSON object per line."""
        req = _role_request(_json_object(body))

        def stream(write: Write) -> None:
            emit = lambda line: write(_dumps(line) + b"\n")  # noqa: E731
            try:
                result = self.gateway.org_paths(req, lambda progress: emit({"progress": progress}))
                emit({"result": result})
            except AppError as e:
                emit({"error": e.body()})
            except Exception as e:
                self.log(f"Unexpected error: {type(e).__name__}")
                emit({"error": INTERNAL})

        return Response(200, [("Content-Type", "application/x-ndjson")], stream=stream)

    def _static(self, method: str, path: str) -> Response:
        root = self.static_dir
        if method not in ("GET", "HEAD") or root is None:
            return _not_found()
        index = os.path.join(root, "index.html")
        file = self._file(root, path)
        if file is None:
            if method != "GET":
                return _not_found()
            file = index  # the web app routes the rest
        try:
            with open(file, "rb") as f:
                content = f.read()
        except OSError:
            return _not_found()
        extension = os.path.splitext(file)[1].lower()
        content_type = _CONTENT_TYPES.get(extension) or mimetypes.guess_type(file)[0] or "application/octet-stream"
        hashed = path.startswith("/assets/")  # Vite names these after their content
        cache = "public, max-age=31536000, immutable" if hashed and file != index else "no-cache"
        return Response(200, [("Content-Type", content_type), ("Cache-Control", cache)], content)

    @staticmethod
    def _file(root: str, path: str) -> str | None:
        """The file of the web app at `path`, never one outside it, nor a hidden one."""
        relative = path.lstrip("/")
        if "\x00" in relative or any(part.startswith(".") for part in relative.split("/") if part):
            return None
        candidate = os.path.realpath(os.path.join(root, relative or "index.html"))
        if not candidate.startswith(root + os.sep) or not os.path.isfile(candidate):
            return None
        return candidate


_DIGITS = re.compile(r"[0-9]+", re.ASCII)


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 120  # seconds a connection may stay idle, or a request take to arrive
    server_version = "aws-sessions"
    sys_version = ""

    def log_message(self, format, *args):  # noqa: A002
        pass  # request lines can carry session ids; the server logs nothing per request

    def _serve(self) -> None:
        app: App = self.server.app  # type: ignore[attr-defined]
        headers: dict[str, str] = {}
        for name, value in self.headers.items():
            headers.setdefault(name.lower(), value)
        if "transfer-encoding" in headers:
            self.close_connection = True
            return self._send(json_response(400, {"code": "BAD_REQUEST", "message": "Chunked bodies are not supported"}))
        lengths = {value.strip() for value in self.headers.get_all("Content-Length") or []}
        if len(lengths) > 1 or not all(_DIGITS.fullmatch(value) for value in lengths):
            self.close_connection = True
            return self._send(json_response(400, {"code": "BAD_REQUEST", "message": "Bad Content-Length"}))
        length = int(lengths.pop()) if lengths else 0
        if not 0 <= length <= MAX_BODY:
            # Read what was sent (up to a bound), so that the client gets the answer instead of a broken pipe.
            left = length if 0 < length <= DRAIN_LIMIT else 0
            while left > 0 and (chunk := self.rfile.read(min(left, 65536))):
                left -= len(chunk)
            self.close_connection = True
            return self._send(json_response(400, {"code": "BAD_REQUEST", "message": "Body too large"}))
        body = self.rfile.read(length) if length else b""
        try:
            response = app.handle(self.command, self.path, headers, body)
        except Exception as e:
            app.log(f"Unexpected error: {type(e).__name__}")
            response = json_response(500, INTERNAL)
        self._send(response)

    def _send(self, response: Response) -> None:
        self.send_response(response.status)
        for name, value in response.headers:
            self.send_header(name, value)
        if response.stream is None:
            self.send_header("Content-Length", str(len(response.body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(response.body)
            return
        # HTTP/1.0 has no chunked encoding: there, the answer ends when the connection closes.
        chunked = self.request_version != "HTTP/1.0"
        if chunked:
            self.send_header("Transfer-Encoding", "chunked")
        else:
            self.close_connection = True
        self.end_headers()
        broken = False

        def write(data: bytes) -> None:
            nonlocal broken
            if broken or not data:
                return
            try:
                self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data) if chunked else data)
                self.wfile.flush()
            except OSError:
                broken = True  # the page went away; the work still ends normally

        response.stream(write)
        if broken:
            self.close_connection = True
            return
        if chunked:
            try:
                self.wfile.write(b"0\r\n\r\n")
            except OSError:
                self.close_connection = True

    def __getattr__(self, name: str):
        # Every method, even one HTTP does not define (`TRACE`, `BREW`), gets the same checks as GET.
        if name.startswith("do_"):
            return self._serve
        raise AttributeError(name)


class _Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self) -> None:
        # HTTPServer.server_bind looks up the host's DNS name, which can take seconds; nothing here needs it.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = str(self.server_address[0]), int(self.server_address[1])

    def handle_error(self, request, client_address) -> None:
        # Never a traceback: its frames could hold request data. A closed connection is not even worth a line.
        error = sys.exc_info()[1]
        if not isinstance(error, OSError):
            print(f"Unexpected error: {type(error).__name__}", file=sys.stderr)


def make_server(host: str, port: int, app_for_port: Callable[[int], App]) -> ThreadingHTTPServer:
    """Binds first, so that port 0 works: the app is made for the port actually bound."""
    server = _Server((host, port), _Handler)
    server.app = app_for_port(server.server_address[1])  # type: ignore[attr-defined]
    return server
