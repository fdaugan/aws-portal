"""Console URL to land on after federation."""

from __future__ import annotations

import re

from .partition import endpoints_for
from .services import find_service


def build_destination(partition: str, region: str | None = None, service: str | None = None) -> str:
    """`service` is a catalog id, or free text: a bare id (`sagemaker`) becomes `<id>/home`,
    anything else (`cloudwatch/home#dashboards`) is used as a path as typed."""
    endpoints = endpoints_for(partition)
    entry = find_service(service) if service else None
    path = "console/home"
    if entry:
        path = entry.path
    elif service:
        free = re.sub(r"^/+", "", service.strip())
        path = f"{free}/home" if re.fullmatch(r"[a-z0-9-]+", free) else free

    if not region or (entry and entry.global_):
        return f"https://{endpoints.console_host}/{path}"

    base, hash_mark, fragment = path.partition("#")
    separator = "&" if "?" in base else "?"
    return f"https://{endpoints.regional_console_host(region)}/{base}{separator}region={region}{hash_mark}{fragment}"
