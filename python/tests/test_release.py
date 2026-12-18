"""The release archive: the package carries the web app, and install.sh or install.ps1 sets up `aws portal`.

The installer tests run the real AWS CLI (skipped without one), always on a scratch config file: the same cases for
install.sh (with sh, not on Windows) and install.ps1 (with pwsh, or the PowerShell named by TEST_POWERSHELL).
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from aws_sessions.cli import default_static_dir, open_in_browser

PYTHON_DIR = Path(__file__).resolve().parents[1]
INSTALL_SH = PYTHON_DIR / "install.sh"
INSTALL_PS1 = PYTHON_DIR / "install.ps1"
AWS = shutil.which("aws")
WINDOWS = os.name == "nt"
SH = None if WINDOWS else shutil.which("sh")
POWERSHELL = os.environ.get("TEST_POWERSHELL") or shutil.which("pwsh")


class StaticDirTest(unittest.TestCase):
    def test_an_installed_package_serves_the_web_app_it_carries(self):
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp, "aws_sessions")
            (package / "web").mkdir(parents=True)
            (package / "web" / "index.html").write_text("<title>AWS Sessions</title>")
            self.assertEqual(default_static_dir(package), str(package / "web"))

    def test_a_checkout_serves_the_build_at_the_root_of_the_repository(self):
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp, "python", "aws_sessions")
            package.mkdir(parents=True)
            self.assertEqual(default_static_dir(package), str(Path(tmp, "dist")))


class OpenInBrowserTest(unittest.TestCase):
    def test_opens_the_link_with_the_program_of_the_system(self):
        started, opened = [], []
        for platform, program in (("darwin", "open"), ("linux", "xdg-open")):
            open_in_browser("http://127.0.0.1:1/unlock", platform, popen=lambda args, **kw: started.append(args), startfile=opened.append)
            self.assertEqual(started[-1], [program, "http://127.0.0.1:1/unlock"])
        open_in_browser("http://127.0.0.1:1/unlock", "win32", popen=lambda args, **kw: started.append(args), startfile=opened.append)
        self.assertEqual(opened, ["http://127.0.0.1:1/unlock"])
        self.assertEqual(len(started), 2)

    def test_a_system_without_a_browser_only_prints_the_link(self):
        def fail(*args, **kwargs):
            raise OSError("no such program")

        open_in_browser("http://127.0.0.1:1/unlock", "linux", popen=fail, startfile=fail)
        open_in_browser("http://127.0.0.1:1/unlock", "win32", popen=fail, startfile=fail)
        open_in_browser("http://127.0.0.1:1/unlock", "sunos5", popen=fail, startfile=fail)


def make_release(root: Path, broken: bool = False) -> Path:
    """What `npm run package` puts in the archive: install.sh next to the package, which carries the web app."""
    release = Path(tempfile.mkdtemp(prefix="release-", dir=root))
    shutil.copytree(PYTHON_DIR / "aws_sessions", release / "aws_sessions", ignore=shutil.ignore_patterns("__pycache__"))
    (release / "aws_sessions" / "web").mkdir()
    (release / "aws_sessions" / "web" / "index.html").write_text("<title>AWS Sessions</title>")
    shutil.copy(INSTALL_SH, release / "install.sh")
    shutil.copy(INSTALL_PS1, release / "install.ps1")
    if broken:
        (release / "aws_sessions" / "__init__.py").write_text("def broken(:\n")
    return release


def stand_in(root: Path, name: str, body: str) -> str:
    """A program to pass as AWS: runs the Python `body`, where `argv` is its arguments and `AWS` the real CLI."""
    script = root / f"{name}.py"
    script.write_text(f"import subprocess, sys\nAWS = {AWS!r}\nargv = sys.argv[1:]\n{body}")
    if WINDOWS:
        program = root / f"{name}.cmd"
        program.write_text(f'@"{sys.executable}" "{script}" %*\n@exit /b %ERRORLEVEL%\n')
        return str(program)
    program = root / name
    program.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{script}" "$@"\n')
    program.chmod(0o755)
    return str(program)


def fake_aws(root: Path, version: str) -> str:
    return stand_in(root, "fake-aws", f"print({version!r})\n")


class InstallCases:
    """What install.sh and install.ps1 both do. `run` runs one of them with the options of install.sh."""

    def run_installer(self, release: Path, args: list[str], env: dict, cwd) -> subprocess.CompletedProcess:
        raise NotImplementedError

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        self.config = self.root / "aws-config"
        self.data = self.root / "data"
        self.dir = self.data / "aws-portal"
        self.env = {
            **{k: v for k, v in os.environ.items() if not k.startswith("AWS_")},
            "AWS_CONFIG_FILE": str(self.config),
            "AWS_SHARED_CREDENTIALS_FILE": str(self.root / "credentials"),
            "XDG_DATA_HOME": str(self.data),
            **({"LOCALAPPDATA": str(self.data)} if WINDOWS else {}),
        }

    def tearDown(self):
        self.tmp.cleanup()

    def install(self, *args, release=None, aws=None, env=None, cwd=None):
        release = release or make_release(self.root)
        env = {**self.env, **(env or {}), **({"AWS": aws} if aws else {})}
        return self.run_installer(release, list(args), env, cwd)

    def other_plugin(self) -> Path:
        other = self.root / "other-plugins"
        (other / "otherplug").mkdir(parents=True, exist_ok=True)
        (other / "otherplug" / "__init__.py").write_text("def awscli_initialize(cli):\n    pass\n")
        return other

    def portal_known(self) -> bool:
        return "invalid choice" not in self.aws("portal", "--no-such-option").stderr.lower()

    def aws(self, *args):
        return subprocess.run([AWS, *args], env=self.env, capture_output=True, text=True, timeout=60)

    def plugins(self) -> dict[str, str]:
        section, found = None, {}
        for line in self.config.read_text().splitlines():
            if m := re.fullmatch(r"\s*\[\s*(.+?)\s*\]\s*", line):
                section = m[1]
            elif section == "plugins" and "=" in line:
                key, value = line.split("=", 1)
                found[key.strip()] = value.strip()
        return found

    def test_installs_then_uninstalls_leaving_the_config_as_it_was(self):
        self.config.write_text("[default]\nregion = eu-west-1\n")
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("aws portal", result.stdout)
        self.assertEqual(self.plugins(), {"cli_legacy_plugin_path": str(self.dir), "portal": "aws_sessions"})
        self.assertTrue((self.dir / "aws_sessions" / "web" / "index.html").is_file())
        self.assertNotIn("invalid choice", self.aws("portal", "--no-such-option").stderr.lower())
        self.assertEqual(self.aws("--version").returncode, 0)

        result = self.install("--uninstall")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.config.read_text(), "[default]\nregion = eu-west-1\n")
        self.assertFalse(self.dir.exists())
        self.assertIn("invalid choice", self.aws("portal", "--no-such-option").stderr.lower())

    def test_reinstalling_replaces_the_files_without_repeating_the_config(self):
        self.config.write_text("[default]\nregion = eu-west-1\n")
        self.assertEqual(self.install().returncode, 0)
        (self.dir / "aws_sessions" / "stale.py").write_text("")
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((self.dir / "aws_sessions" / "stale.py").exists())
        self.assertEqual(self.config.read_text().count("aws_sessions"), 1)
        self.assertEqual(self.config.read_text().count("[plugins]"), 1)

    def test_shares_the_plugin_folder_setting_with_another_plugin(self):
        other = self.root / "other-plugins"
        (other / "otherplug").mkdir(parents=True)
        (other / "otherplug" / "__init__.py").write_text("def awscli_initialize(cli):\n    pass\n")
        original = f"[plugins]\ncli_legacy_plugin_path = {other}\nother = otherplug\n"
        self.config.write_text(original)
        result = self.install("--dir", str(self.root / "elsewhere"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            self.plugins(),
            {"cli_legacy_plugin_path": f"{other}{os.pathsep}{self.root / 'elsewhere'}", "other": "otherplug", "portal": "aws_sessions"},
        )
        self.assertNotIn("invalid choice", self.aws("portal", "--no-such-option").stderr.lower())
        result = self.install("--uninstall", "--dir", str(self.root / "elsewhere"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.config.read_text(), original)

    def test_a_package_that_breaks_the_cli_is_taken_back_out(self):
        self.config.write_text("[default]\nregion = eu-west-1\n")
        result = self.install(release=make_release(self.root, broken=True))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.config.read_text(), "[default]\nregion = eu-west-1\n")
        self.assertFalse((self.dir / "aws_sessions").exists())
        self.assertEqual(self.aws("--version").returncode, 0)

    def test_refuses_a_cli_whose_python_is_too_old(self):
        self.config.write_text("[default]\n")
        for version, says in (("aws-cli/2.11.0 Python/3.9.11 Darwin/27 exe/arm64", "3.10"), ("aws-cli/1.33.0 Python/3.12.1 Darwin/27", "v2")):
            result = self.install(aws=fake_aws(self.root, version))
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(says, result.stderr)
            self.assertEqual(self.config.read_text(), "[default]\n")
            self.assertFalse(self.dir.exists())

    def test_leftover_plugin_entries_without_a_folder_are_refused(self):
        # CLI v2 ignores [plugins] entries until a plugin folder is set: setting one would load them.
        original = "[plugins]\nendpoint = awscli_plugin_endpoint\n"
        self.config.write_text(original)
        result = self.install()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("endpoint", result.stderr)
        self.assertEqual(self.config.read_text(), original)
        self.assertEqual(self.aws("--version").returncode, 0)
        self.assertFalse(self.dir.exists())

    def test_edits_the_file_the_cli_reads_when_its_path_starts_with_a_tilde(self):
        other = self.other_plugin()
        original = f"[plugins]\ncli_legacy_plugin_path = {other}\nother = otherplug\n"
        self.config.write_text(original)
        self.env["AWS_CONFIG_FILE"] = "~/" + os.path.relpath(self.config, os.path.expanduser("~"))
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.plugins()["cli_legacy_plugin_path"], f"{other}{os.pathsep}{self.dir}")
        self.assertTrue(self.portal_known())
        self.assertEqual(self.install("--uninstall").returncode, 0)
        self.assertEqual(self.config.read_text(), original)

    def test_refuses_plugin_lines_the_cli_would_duplicate(self):
        other = self.other_plugin()
        for original in (
            f"[plugins]\nCLI_LEGACY_PLUGIN_PATH = {other}\nother = otherplug\n",
            f"[plugins]\ncli_legacy_plugin_path: {other}\nother = otherplug\n",
        ):
            self.config.write_text(original)
            result = self.install()
            self.assertNotEqual(result.returncode, 0, original)
            self.assertIn("cli_legacy_plugin_path = ", result.stderr)
            self.assertEqual(self.config.read_text(), original)
            self.assertEqual(self.aws("--version").returncode, 0)

    def test_refuses_to_install_behind_another_copy_on_the_plugin_path(self):
        # The CLI imports the first aws_sessions on its plugin path: a source checkout would keep winning.
        checkout = self.root / "checkout"
        shutil.copytree(PYTHON_DIR / "aws_sessions", checkout / "aws_sessions", ignore=shutil.ignore_patterns("__pycache__"))
        original = f"[plugins]\ncli_legacy_plugin_path = {checkout}\nportal = aws_sessions\n"
        self.config.write_text(original)
        result = self.install()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(str(checkout), result.stderr)
        self.assertEqual(self.config.read_text(), original)
        self.assertFalse(self.dir.exists())

    def test_a_failed_upgrade_keeps_the_working_install(self):
        self.config.write_text("[default]\n")
        self.assertEqual(self.install().returncode, 0)
        installed = self.config.read_text()
        result = self.install(release=make_release(self.root, broken=True))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.config.read_text(), installed)
        self.assertNotIn("def broken", (self.dir / "aws_sessions" / "__init__.py").read_text())
        self.assertTrue(self.portal_known())

    @unittest.skipIf(WINDOWS or (hasattr(os, "geteuid") and os.geteuid() == 0), "needs a file this user cannot read")
    def test_an_upgrade_that_cannot_copy_its_files_keeps_the_working_install(self):
        # The copy fails before the installed files are moved aside: they must stay, as the config still loads them.
        self.config.write_text("[default]\n")
        self.assertEqual(self.install().returncode, 0)
        installed = self.config.read_text()
        release = make_release(self.root)
        unreadable = release / "aws_sessions" / "web" / "index.html"
        unreadable.chmod(0)
        try:
            result = self.install(release=release)
        finally:
            unreadable.chmod(0o644)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.config.read_text(), installed)
        self.assertTrue((self.dir / "aws_sessions" / "web" / "index.html").is_file())
        self.assertTrue(self.portal_known())
        self.assertEqual(self.aws("--version").returncode, 0)

    def test_uninstall_keeps_the_files_when_this_config_does_not_load_them(self):
        self.config.write_text("[default]\n")
        self.assertEqual(self.install().returncode, 0)
        elsewhere = self.root / "other-config"
        elsewhere.write_text("[default]\n")
        result = self.install("--uninstall", env={"AWS_CONFIG_FILE": str(elsewhere)})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(str(elsewhere), result.stderr)
        self.assertTrue((self.dir / "aws_sessions" / "web" / "index.html").is_file())
        self.assertTrue(self.portal_known())

    def test_a_warning_from_the_cli_does_not_stop_the_install(self):
        wrapper = stand_in(
            self.root,
            "noisy-aws",
            'if "--version" in argv:\n    print("aws-sessions: some warning", file=sys.stderr)\nsys.exit(subprocess.call([AWS, *argv]))\n',
        )
        self.config.write_text("[default]\n")
        result = self.install(aws=wrapper)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_a_relative_folder_is_the_same_folder_on_uninstall(self):
        self.config.write_text("[plugins]\n# my notes\n")
        self.assertEqual(self.install("--dir", "my dir/", cwd=self.root).returncode, 0)
        self.assertEqual(self.plugins()["cli_legacy_plugin_path"], str(self.root / "my dir"))
        result = self.install("--uninstall", "--dir", "./my dir", cwd=self.root)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.config.read_text(), "[plugins]\n# my notes\n")
        self.assertFalse((self.root / "my dir").exists())

    def test_uninstalling_twice_keeps_the_first_backup(self):
        self.config.write_text("[default]\n")
        self.assertEqual(self.install().returncode, 0)
        self.assertEqual(self.install("--uninstall").returncode, 0)
        self.assertEqual(self.install("--uninstall").returncode, 0)
        backups = list(self.root.glob("aws-config.aws-portal-backup*"))
        self.assertEqual(len(backups), 1)
        self.assertIn("aws_sessions", backups[0].read_text())

    def test_a_cli_call_failing_halfway_leaves_everything_as_it_was(self):
        # The second `aws configure set` fails: the first one's line must not stay behind.
        count = self.root / "configure-calls"
        wrapper = stand_in(
            self.root,
            "failing-aws",
            "if argv[:1] == ['configure']:\n"
            f"    with open({str(count)!r}, 'a') as f:\n"
            "        f.write('x\\n')\n"
            f"    if len(open({str(count)!r}).readlines()) >= 2:\n"
            "        print('simulated failure', file=sys.stderr)\n"
            "        sys.exit(255)\n"
            "sys.exit(subprocess.call([AWS, *argv]))\n",
        )
        self.config.write_text("[default]\nregion = eu-west-1\n")
        result = self.install(aws=wrapper)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("back as they were", result.stderr)
        self.assertEqual(self.config.read_text(), "[default]\nregion = eu-west-1\n")
        self.assertFalse(self.dir.exists())


@unittest.skipUnless(AWS and SH, "needs the AWS CLI v2 on PATH, and sh (not on Windows)")
class InstallShTest(InstallCases, unittest.TestCase):
    def run_installer(self, release, args, env, cwd):
        return subprocess.run(
            [SH, str(release / "install.sh"), *args], env=env, cwd=cwd, capture_output=True, text=True, timeout=120
        )


@unittest.skipUnless(AWS and POWERSHELL, "needs the AWS CLI v2 on PATH, and PowerShell (pwsh, or TEST_POWERSHELL)")
class InstallPs1Test(InstallCases, unittest.TestCase):
    OPTIONS = {"--dir": "-Dir", "--uninstall": "-Uninstall"}

    def run_installer(self, release, args, env, cwd):
        command = [POWERSHELL, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]
        if not WINDOWS:
            command.remove("-ExecutionPolicy")
            command.remove("Bypass")
        args = [self.OPTIONS.get(a, a) for a in args]
        return subprocess.run(
            [*command, str(release / "install.ps1"), *args], env=env, cwd=cwd, capture_output=True, text=True, timeout=180
        )
