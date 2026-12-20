"""Downloading AWS's icon package: finding its link, keeping its 16-pixel icons, saying why it failed."""

import http.server
import io
import re
import threading
import time
import unittest
import zipfile
from unittest import mock

from aws_sessions import aws_icons
from aws_sessions.aws_icons import (
    ICONS_PAGE,
    MAX_PACKAGE_BYTES,
    TooLarge,
    download_aws_icons,
    find_package_url,
    is_svg_document,
    read_icons,
)
from aws_sessions.errors import AppError
from aws_sessions.fake_gateway import FakeGateway
from aws_sessions.gateway import _https_fetcher

# Made up for the tests: no AWS icon is in this repository.
SVG = '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#7AA116"/></svg>'
PACKAGE = "https://d1.awsstatic.com/onedam/x/architecture-icon-release/Icon-package_07312026.abc123.zip"
KEPT_NAME = re.compile(r"^Arch(-Category)?_[A-Za-z0-9&_-]+_16\.svg$")


def zip_of(entries: dict) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in entries.items():
            z.writestr(name, content if isinstance(content, bytes) else content.encode())
    return buffer.getvalue()


class FakeFetch:
    """Answers each URL from `responses`: (status, body), or an exception to raise."""

    def __init__(self, responses: dict):
        self.responses = responses
        self.limits: dict[str, int] = {}

    def __call__(self, url: str, max_bytes: int):
        self.limits[url] = max_bytes
        answer = self.responses[url]
        if isinstance(answer, BaseException):
            raise answer
        return answer


class FindPackageTest(unittest.TestCase):
    def test_finds_the_icon_package_link_and_no_other(self):
        page = (
            '<a href="https://d1.awsstatic.com/onedam/x/architecture-icon-release/Microsoft-PPTx-toolkits_07312026.f.zip">PPTx</a>'
            f'<a href="{PACKAGE}">Icons</a>'
        )
        self.assertEqual(find_package_url(page), PACKAGE)
        self.assertIsNone(find_package_url('<a href="https://example.com/architecture-icon-release/Icon-package_1.zip">'))
        self.assertIsNone(
            find_package_url('<a href="https://d1.awsstatic.com.evil.example/architecture-icon-release/Icon-package_1.zip">')
        )


class ReadIconsTest(unittest.TestCase):
    def test_keeps_the_16_pixel_service_and_category_icons_only(self):
        package = zip_of(
            {
                "Icon-package/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg": SVG,
                "Icon-package/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg": SVG,
                "Icon-package/Arch-Category_16/Arch-Category_Storage_16.svg": SVG,
                "Icon-package/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.png": "png",
                "__MACOSX/Icon-package/Arch_Storage/16/._Arch_AWS-Lambda_16.svg": SVG,
                "Icon-package/Arch_Compute/16/Arch_Amazon-EC2_16.svg": "<html></html>",
                "Icon-package/Arch_Compute/16/Arch_AWS-Lambda_16.svg": SVG.replace("</svg>", "<!--" + "x" * 32768 + "--></svg>"),
                "Icon-package/Arch_Analytics/16/Arch_AWS-Glue_16.svg": b"\xff\xfe<svg>",
                "Icon-package/Arch_Management/16/Arch_Amazon-CloudWatch_16.svg": "<!--a-->" * 40 + "<x>",
                "Icon-package/copy/Arch_Amazon-Simple-Storage-Service_16.svg": SVG.replace("<rect", "<circle"),
            }
        )
        self.assertEqual(
            read_icons(package),
            {"Arch_Amazon-Simple-Storage-Service_16.svg": SVG, "Arch-Category_Storage_16.svg": SVG},
        )

    def test_keeps_names_with_an_ampersand_or_a_variant(self):
        # Two real kinds of names in the July 2026 package.
        names = ["Arch_AWS-Elemental-Appliances-&-Software_16.svg", "Arch_AWS-Marketplace_Dark_16.svg"]
        self.assertEqual(sorted(read_icons(zip_of({f"p/{n}": SVG for n in names}))), sorted(names))

    def test_stops_reading_past_the_total_size_cap(self):
        package = zip_of({f"p/Arch_Service-{i}_16.svg": SVG for i in range(10)})
        with mock.patch.object(aws_icons, "MAX_READ_BYTES", len(SVG) * 3):
            self.assertEqual(len(read_icons(package)), 3)

    def test_the_svg_check_stays_fast_on_many_comments(self):
        start = time.monotonic()
        self.assertFalse(is_svg_document("<!--a-->" * 40 + "<x>"))
        self.assertLess(time.monotonic() - start, 0.1)
        self.assertTrue(is_svg_document("\ufeff <!-- c --> <svg>"))
        self.assertFalse(is_svg_document("<!DOCTYPE svg><svg>"))


class DownloadTest(unittest.TestCase):
    def test_downloads_the_package_named_on_the_page(self):
        fetch = FakeFetch(
            {
                ICONS_PAGE: (200, f'<a href="{PACKAGE}">'.encode()),
                PACKAGE: (200, zip_of({"p/Arch_AWS-Lambda_16.svg": SVG})),
            }
        )
        self.assertEqual(
            download_aws_icons(fetch),
            {"source": "Icon-package_07312026.abc123", "icons": {"Arch_AWS-Lambda_16.svg": SVG}},
        )
        self.assertEqual(fetch.limits, {ICONS_PAGE: MAX_PACKAGE_BYTES, PACKAGE: MAX_PACKAGE_BYTES})

    def test_says_why_a_download_failed(self):
        page = (200, f'<a href="{PACKAGE}">'.encode())
        cases = [
            ({ICONS_PAGE: OSError("blocked")}, "AWS's icons site could not be reached (blocked)"),
            ({ICONS_PAGE: (500, b"")}, "AWS's icons page answered HTTP 500"),
            (
                {ICONS_PAGE: (200, b"<html></html>")},
                "No icon package link on AWS's icons page (https://aws.amazon.com/architecture/icons/)",
            ),
            ({ICONS_PAGE: page, PACKAGE: (404, b"")}, "The icon package download answered HTTP 404"),
            ({ICONS_PAGE: page, PACKAGE: TooLarge()}, "The icon package is larger than 50 MB"),
            ({ICONS_PAGE: page, PACKAGE: (200, b"not a zip")}, "The icon package is not a zip file"),
            (
                {ICONS_PAGE: page, PACKAGE: (200, zip_of({"p/readme.txt": "x"}))},
                "The icon package holds no 16-pixel service or category icon",
            ),
        ]
        for responses, message in cases:
            with self.subTest(message=message):
                with self.assertRaises(AppError) as caught:
                    download_aws_icons(FakeFetch(responses))
                self.assertEqual((caught.exception.code, caught.exception.message), ("AWS_ERROR", message))


class Body(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Length", "2048")
        self.end_headers()
        self.wfile.write(b"x" * 2048)

    def log_message(self, format, *args):
        pass


class HttpsFetcherTest(unittest.TestCase):
    def test_reads_a_body_up_to_its_limit(self):
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Body)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_address[1]}/"
        fetch = _https_fetcher(None)
        with mock.patch.dict("os.environ", {"NO_PROXY": "*", "no_proxy": "*"}):
            self.assertEqual(fetch(url, 4096), (200, b"x" * 2048))
            with self.assertRaises(TooLarge):
                fetch(url, 1024)


class FakeGatewayIconsTest(unittest.TestCase):
    def test_answers_made_up_icons_without_the_network(self):
        result = FakeGateway().aws_icons()
        self.assertEqual(result["source"], "Icon-package_fake")
        self.assertIn("Arch_Amazon-CloudWatch_16.svg", result["icons"])
        for name, svg in result["icons"].items():
            self.assertRegex(name, KEPT_NAME)
            self.assertTrue(is_svg_document(svg), name)


if __name__ == "__main__":
    unittest.main()
