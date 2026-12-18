"""Start-up: `aws portal` (AWS CLI plugin) or `python -m aws_sessions`."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from collections.abc import Callable, Mapping
from pathlib import Path

from .app import App, make_server
from .child_env import child_env
from .config import DEFAULT_PORT, DESCRIPTION, DEV_PORT, HOST
from .secret import default_secret_dir, ensure_secret



def default_static_dir(package_dir: Path) -> str:
    """The web app the package carries (`web/`, in a release), else the build of the repository it lives in."""
    carried = package_dir / "web"
    if (carried / "index.html").is_file():
        return str(carried)
    return str(package_dir.parents[1] / "dist")


DEFAULT_STATIC_DIR = default_static_dir(Path(__file__).resolve().parent)


def serve(
    dev: bool = False,
    fake: bool = False,
    open_browser: bool = True,
    env: Mapping[str, str] = os.environ,
    out=None,
    err=None,
    static_dir: str = DEFAULT_STATIC_DIR,
    secret_dir: str | None = None,
    on_ready: Callable[[object], None] | None = None,
) -> int:
    out = out or sys.stdout
    err = err or sys.stderr
    if sys.version_info < (3, 10):
        print("AWS Sessions needs Python 3.10 or later (the AWS CLI v2 comes with one).", file=err)
        return 1
    try:
        port = int(env.get("AWS_SESSIONS_PORT") or DEFAULT_PORT)
    except ValueError:
        print("AWS_SESSIONS_PORT must be a port number.", file=err)
        return 1
    if env.get("AWS_SESSIONS_PORT"):
        print(
            f"Warning: AWS_SESSIONS_PORT={port}. Settings are stored in the browser per address, "
            "so this port starts with empty settings (use Export/Import to move them).",
            file=err,
        )
    if not dev and not os.path.isfile(os.path.join(static_dir, "index.html")):
        print('Run "npm run build" first.', file=err)
        return 1

    secret = ensure_secret(secret_dir or default_secret_dir(env))
    if fake:
        from .fake_gateway import FakeGateway

        gateway = FakeGateway(step=0.4)
    else:
        from .gateway import RealGateway, create_default_deps
        from .sso_config import default_config_path
        from .token_cache import default_cache_dir

        gateway = RealGateway(create_default_deps(default_config_path(), default_cache_dir()))

    def app_for(bound: int) -> App:
        origins = [f"http://{HOST}:{bound}"] + ([f"http://{HOST}:{DEV_PORT}"] if dev else [])
        return App(gateway, bound, secret, origins, static_dir=None if dev else static_dir)

    try:
        server = make_server(HOST, port, app_for)
    except OSError as e:
        print(f"Cannot listen on {HOST}:{port}: {e.strerror or e}", file=err)
        return 1
    origin = f"http://{HOST}:{DEV_PORT if dev else server.server_address[1]}"
    unlock_url = f"{origin}/unlock#{secret}"
    print(f"AWS Sessions{' (fake data)' if fake else ''}: {origin}", file=out)
    print(f"Unlock this browser: {unlock_url}", file=out, flush=True)
    if open_browser:
        open_in_browser(unlock_url)
    if on_ready:
        on_ready(server)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


def open_in_browser(url: str, platform: str = sys.platform, popen=subprocess.Popen, startfile=getattr(os, "startfile", None)) -> None:
    """Opens the link in the default browser, if the system has a way: the link is printed anyway."""
    try:
        if platform == "win32":
            if startfile:
                startfile(url)
            return
        opener = {"darwin": "open", "linux": "xdg-open"}.get(platform)
        if opener:
            popen([opener, url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=child_env())
    except OSError:
        pass


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m aws_sessions", description=DESCRIPTION)
    parser.add_argument("--fake", action="store_true", help="built-in fake sessions and accounts; no AWS call")
    parser.add_argument("--no-open", action="store_true", help="do not open the unlock link in the browser")
    parser.add_argument("--dev", action="store_true", help="for the Vite dev server on port 47821; no built files")
    args = parser.parse_args(argv)
    return serve(dev=args.dev, fake=args.fake, open_browser=not args.no_open)
