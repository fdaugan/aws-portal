"""Stand-ins for botocore clients: same method names, canned answers, recorded calls."""

from __future__ import annotations

import os
import stat
import threading


class FakeClientError(Exception):
    """Shaped like botocore's ClientError: the error code and message are in `response`."""

    def __init__(self, code: str, message: str = "message"):
        super().__init__(f"An error occurred ({code}): {message}")
        self.response = {"Error": {"Code": code, "Message": message}}


class FakeClient:
    """`handlers` maps an operation name (`list_accounts`) to a function of the call's keyword arguments,
    or to a list of answers given in turn. An answer that is an exception is raised."""

    def __init__(self, **handlers):
        self.handlers = handlers
        self.calls: list[tuple[str, dict]] = []
        self._lock = threading.Lock()

    def __getattr__(self, name):
        if name not in self.handlers:
            raise AttributeError(name)

        def operation(**kwargs):
            with self._lock:
                self.calls.append((name, kwargs))
                handler = self.handlers[name]
                answer = handler.pop(0) if isinstance(handler, list) else None
            if not isinstance(handler, list):
                answer = handler(**kwargs)
            if isinstance(answer, BaseException):
                raise answer
            return answer

        return operation

    def called(self, name: str) -> list[dict]:
        return [kwargs for op, kwargs in self.calls if op == name]


def assert_mode(test, path: str, mode: int) -> None:
    """Checks POSIX permissions. Windows has none to check: files in the user's profile are private through its ACL."""
    if os.name != "nt":
        test.assertEqual(stat.S_IMODE(os.stat(path).st_mode), mode)
