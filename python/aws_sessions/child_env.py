"""The environment for programs this server starts (`aws sso login`, the browser opener)."""

from __future__ import annotations

import os
import sys
from collections.abc import Mapping


def child_env(env: Mapping[str, str] | None = None, frozen: bool | None = None) -> dict[str, str]:
    """AWS's official CLI is a frozen bundle that, on Linux, points LD_LIBRARY_PATH at its own libraries and keeps
    the previous value in LD_LIBRARY_PATH_ORIG. Other programs must get the previous value, or none, as the CLI
    itself does when it opens a browser (botocore.utils.original_ld_library_path)."""
    result = dict(os.environ if env is None else env)
    if frozen is None:
        frozen = bool(getattr(sys, "frozen", False))
    if frozen:
        original = result.pop("LD_LIBRARY_PATH_ORIG", None)
        if original is not None:
            result["LD_LIBRARY_PATH"] = original
        else:
            result.pop("LD_LIBRARY_PATH", None)
    return result
