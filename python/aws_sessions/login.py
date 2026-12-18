"""`aws sso login`, started in the background: the CLI opens the browser page where the user approves."""

from __future__ import annotations

import subprocess
import threading

from .child_env import child_env
from .errors import AppError
from .sso_config import SsoSessionDef


def login_args(d: SsoSessionDef) -> list[str]:
    if d.sso_session_names:
        return ["sso", "login", "--sso-session", d.sso_session_names[0]]
    return ["sso", "login", "--profile", d.legacy_profiles[0]]


def login_command(d: SsoSessionDef) -> str:
    return "aws " + " ".join(login_args(d))


def is_aws_cli_available(run=subprocess.run) -> bool:
    try:
        run(["aws", "--version"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10, check=True, env=child_env())
        return True
    except (OSError, subprocess.SubprocessError):
        return False


def start_login(d: SsoSessionDef, popen=subprocess.Popen) -> None:
    try:
        child = popen(
            ["aws", *login_args(d)],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
            env=child_env(),
        )
    except OSError as e:
        raise AppError("LOGIN_UNAVAILABLE", f"Cannot run the AWS CLI: {e.strerror or e}") from None
    threading.Thread(target=child.wait, daemon=True).start()  # reap it when it ends
