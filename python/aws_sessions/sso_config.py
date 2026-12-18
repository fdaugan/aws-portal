"""SSO sessions read from the AWS config file: `[sso-session …]` sections and legacy profiles."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from urllib.parse import urlsplit


@dataclass
class IniSection:
    type: str  # "profile" | "sso-session" | "other"
    name: str
    values: dict[str, str] = field(default_factory=dict)


# As Python's configparser, which the CLI uses: a header runs to the line's last ']', and text after it is ignored.
_HEADER = re.compile(r"\[(.+)\]")
_TITLE = re.compile(r"^(profile|sso-session)\s+(.+)$")


def parse_ini(text: str) -> list[IniSection]:
    """Minimal AWS-style INI parser: top-level `key = value` pairs only; nested (indented) values are skipped. Like the
    CLI's configparser, a key ends at its first '=' or ':', and is read in lower case."""
    sections: list[IniSection] = []
    current: IniSection | None = None
    for raw_line in re.split(r"\r?\n", text):
        trimmed = raw_line.strip()
        if not trimmed or trimmed.startswith("#") or trimmed.startswith(";"):
            continue
        header = _HEADER.match(trimmed)
        if header:
            current = _section_for(header.group(1).strip())
            sections.append(current)
            continue
        if current is None or raw_line[:1].isspace():
            continue  # nested sub-property
        delimiter = re.search(r"[=:]", trimmed)
        if not delimiter or delimiter.start() == 0:
            continue
        current.values[trimmed[: delimiter.start()].strip().lower()] = trimmed[delimiter.end() :].strip()
    return sections


def _section_for(title: str) -> IniSection:
    if title == "default":
        return IniSection("profile", "default")
    m = _TITLE.match(title)
    if m:
        return IniSection(m.group(1), m.group(2).strip())
    return IniSection("other", title)


@dataclass
class SsoSessionDef:
    id: str  # normalised SSO start URL
    name: str
    start_url: str
    sso_region: str
    sso_session_names: list[str] = field(default_factory=list)
    legacy_start_urls: list[str] = field(default_factory=list)
    legacy_profiles: list[str] = field(default_factory=list)


def normalize_start_url(url: str) -> str:
    return re.sub(r"/+$", "", re.sub(r"#/?$", "", url.strip()))


def _host_label(url: str) -> str:
    try:
        host = urlsplit(url).hostname
    except ValueError:
        return url
    return (host.split(".")[0] if host else "") or url


def parse_sso_sessions(text: str) -> list[SsoSessionDef]:
    by_id: dict[str, SsoSessionDef] = {}

    def entry(raw_url: str, region: str) -> SsoSessionDef:
        sid = normalize_start_url(raw_url)
        d = by_id.get(sid)
        if d is None:
            d = by_id[sid] = SsoSessionDef(id=sid, name="", start_url=raw_url, sso_region=region)
        if not d.sso_region:
            d.sso_region = region
        return d

    for section in parse_ini(text):
        url = section.values.get("sso_start_url")
        if not url:
            continue
        region = section.values.get("sso_region", "")
        if section.type == "sso-session":
            entry(url, region).sso_session_names.append(section.name)
        elif section.type == "profile":
            d = entry(url, region)
            if url not in d.legacy_start_urls:
                d.legacy_start_urls.append(url)
            d.legacy_profiles.append(section.name)

    for d in by_id.values():
        d.name = d.sso_session_names[0] if d.sso_session_names else _host_label(d.id)
    return list(by_id.values())


def parse_profiles(text: str) -> list[dict]:
    """Every profile of the config, by name; an SSO profile also gives its session (normalised start URL), account and
    role. Nothing else of the profile is returned."""
    sections = parse_ini(text)
    session_urls = {s.name: s.values.get("sso_start_url", "") for s in sections if s.type == "sso-session"}
    profiles = []
    for s in sections:
        if s.type != "profile":
            continue
        profile = {"name": s.name}
        url = session_urls.get(s.values["sso_session"], "") if "sso_session" in s.values else s.values.get("sso_start_url", "")
        if url:
            profile["sessionId"] = normalize_start_url(url)
        for key, name in (("sso_account_id", "accountId"), ("sso_role_name", "roleName")):
            if s.values.get(key):
                profile[name] = s.values[key]
        profiles.append(profile)
    return profiles


def load_profiles(config_path: str) -> list[dict]:
    try:
        with open(config_path, encoding="utf-8", errors="replace") as f:
            return parse_profiles(f.read())
    except FileNotFoundError:
        return []


def default_config_path() -> str:
    return os.environ.get("AWS_CONFIG_FILE") or os.path.join(os.path.expanduser("~"), ".aws", "config")


def load_sso_sessions(config_path: str) -> list[SsoSessionDef]:
    try:
        with open(config_path, encoding="utf-8", errors="replace") as f:
            text = f.read()
    except FileNotFoundError:
        return []
    return parse_sso_sessions(text)
