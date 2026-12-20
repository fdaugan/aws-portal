"""AWS's architecture icons: the package named on AWS's icons page, and its 16-pixel service and category icons.

Only on a click in Settings. The icons are AWS's; each user downloads their own copy, never kept in this repository."""

from __future__ import annotations

import io
import re
import zipfile
from collections.abc import Callable
from urllib.parse import urlsplit

from .errors import AppError

ICONS_PAGE = "https://aws.amazon.com/architecture/icons/"
MAX_PACKAGE_BYTES = 50 * 1024 * 1024
MAX_ICON_BYTES = 32 * 1024
# The icons read from one package, in all: the July 2026 one has about 0.9 MB of them.
MAX_READ_BYTES = 8 * 1024 * 1024

# The only sites read, over HTTPS: AWS's icons page, and AWS's file server for the package (redirects included).
AWS_SITES = ("aws.amazon.com", "d1.awsstatic.com")

# Only AWS's own file server, and only its icon package.
_PACKAGE_URL = re.compile(
    r"https://d1\.awsstatic\.com/[A-Za-z0-9/._-]*architecture-icon-release/Icon-package_[A-Za-z0-9._-]+\.zip"
)
_KEPT_NAME = re.compile(r"^Arch(-Category)?_[A-Za-z0-9&_-]+_16\.svg$")
# The same test as the page's: a BOM, an XML declaration and comments may come before the <svg> element.
# A comment's text never runs past `-->`, so many comments in a row are read in one pass.
_SVG_DOCUMENT = re.compile(r"^\ufeff?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--(?:[^-]|-(?!->))*-->\s*)*<svg[\s>]")


class TooLarge(Exception):
    """A response body larger than the limit asked for."""


# (url, max bytes) -> (HTTP status, body). Raises TooLarge past the limit, and OSError when the site can't be reached.
Fetch = Callable[[str, int], tuple[int, bytes]]


def is_svg_document(text: str) -> bool:
    return _SVG_DOCUMENT.match(text) is not None


def is_aws_site_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
        return parts.scheme == "https" and parts.hostname in AWS_SITES and parts.port in (None, 443)
    except ValueError:
        return False


def find_package_url(page: str) -> str | None:
    m = _PACKAGE_URL.search(page)
    return m.group(0) if m else None


def _fail(message: str) -> AppError:
    return AppError("AWS_ERROR", message)


def read_icons(package: bytes) -> dict[str, str]:
    """File name -> SVG text, for each 16-pixel service and category icon of the zip. The first of a name wins."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(package))
    except zipfile.BadZipFile:
        raise _fail("The icon package is not a zip file") from None
    icons: dict[str, str] = {}
    read = 0
    with archive:
        for info in archive.infolist():
            name = info.filename.rsplit("/", 1)[-1]
            if not _KEPT_NAME.match(name) or name in icons or info.file_size > MAX_ICON_BYTES:
                continue
            # The size an entry declares may lie: read at most one icon's worth, and count what was read.
            try:
                with archive.open(info) as entry:
                    data = entry.read(MAX_ICON_BYTES + 1)
                text = data.decode("utf-8")
            except Exception:  # an entry that can't be read (damaged, encrypted, not UTF-8) is skipped
                continue
            read += len(data)
            if read > MAX_READ_BYTES:
                break
            if len(data) <= MAX_ICON_BYTES and is_svg_document(text):
                icons[name] = text
    return icons


def download_aws_icons(fetch: Fetch) -> dict:
    """{"source": <package name>, "icons": {<file name>: <svg text>}}, from the package named on AWS's icons page."""
    try:
        status, page = fetch(ICONS_PAGE, MAX_PACKAGE_BYTES)
        if status != 200:
            raise _fail(f"AWS's icons page answered HTTP {status}")
        url = find_package_url(page.decode("utf-8", "replace"))
        if not url:
            raise _fail(f"No icon package link on AWS's icons page ({ICONS_PAGE})")
        status, package = fetch(url, MAX_PACKAGE_BYTES)
    except TooLarge:
        raise _fail("The icon package is larger than 50 MB") from None
    except OSError as e:
        reason = getattr(e, "reason", None) or e
        raise _fail(f"AWS's icons site could not be reached ({reason})") from None
    if status != 200:
        raise _fail(f"The icon package download answered HTTP {status}")
    icons = read_icons(package)
    if not icons:
        raise _fail("The icon package holds no 16-pixel service or category icon")
    return {"source": url.rsplit("/", 1)[-1].removesuffix(".zip"), "icons": icons}
