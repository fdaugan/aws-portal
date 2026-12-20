# Copy-paste install, and the first release

## Intent

Publish the first release of AWS Portal, and make installing it a block of commands copied from the README (or the
project page) and pasted as is: nothing to edit, no version to type, no other step. The commands fetch the release
with `curl`; no script is piped into a shell.

**Goals**

- One block for macOS and Linux, one for Windows, that install or upgrade the latest release.
- The same blocks on the project page.
- Release 0.1.0, the version `package.json` already has.

**Non-goals**

- Package managers (Homebrew, Scoop, winget).
- Changing the installers: `install.sh` and `install.ps1` keep their checks and their rollback as they are tested
  today.

**Anti-goals** (a failure even if it works)

- A pipe into a shell, or a placeholder the reader must replace.
- Commands that mix files from an earlier download, or from a folder that happens to be named `aws-portal`, into
  the install.

## Approaches

- **A. An archive name without the version (picked).** Each release publishes `aws-portal.tar.gz`, which extracts
  to `aws-portal/`, so GitHub's link to the latest release always names it. The README block downloads it with
  `curl`, extracts it and runs the installer, in a new empty folder each time.
- **B. A small installer script, downloaded then run.** Two shorter commands, but a second script per platform to
  write and test on three shells, and a script from the web still run unread: what refusing the pipe guards
  against.
- **C. Keep the versioned name, and have the commands look up the latest version.** Dropped: cryptic commands,
  different on macOS and Windows.

## Design

1. **The archive.** `npm run package` writes `release/aws-portal.tar.gz`, whose top folder is `aws-portal/`
   (today `aws-portal-<version>.tar.gz` and `aws-portal-<version>/`). Its `README.txt` keeps the version on its
   first line. *Call:* a release publishes only this archive. A second copy with the version in its name would
   extract to the same folder, and a given version stays reachable at
   `https://github.com/fdaugan/aws-portal/releases/download/v<version>/aws-portal.tar.gz`.
2. **The release job** uploads `release/aws-portal.tar.gz`; the rest of it (tag matches `package.json`,
   generated notes) stays.
3. **The README**, under Install → From a release:

   ```sh
   cd "$(mktemp -d)"
   curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
   tar -xzf aws-portal.tar.gz
   aws-portal/install.sh
   ```

   ```powershell
   cd (New-Item -Type Directory "$env:TEMP\aws-portal-$(Get-Random)")
   curl.exe -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
   tar -xzf aws-portal.tar.gz
   powershell -ExecutionPolicy Bypass -File aws-portal\install.ps1
   ```

   then `aws portal`. Pasting the same block again upgrades. Uninstall is the same block with `--uninstall`
   (`-Uninstall`) on its last line. `curl.exe`, not `curl`, because `curl` is another command in Windows
   PowerShell 5.1. Windows 10 and later ship `curl.exe` and `tar`. The development table's line on
   `npm run package` names the new archive.
4. **The project page** (`site/index.html`) shows the same blocks in its Install section, and its animated tour
   (`site/app.js`) types the new names.
5. **Checks.**
   - A test fails when the README or the project page names another archive or address than the one the release
     publishes, or when their blocks differ.
   - *Call:* after the release job, a CI job on Ubuntu, macOS and Windows runs the README's blocks as written,
     against the published release, then the uninstall block. This is what a reader pastes, including on
     Windows, which can't be tried locally.
6. **The release.**
   1. Push main, and wait for CI to pass.
   2. Push the tag `v0.1.0`. The release job publishes the archive, then the new job checks the blocks.
   3. Run the macOS block on this Mac, with the AWS config and the install folder pointed at a scratch folder
      (`AWS_CONFIG_FILE`, `XDG_DATA_HOME`), so `~/.aws/config` is never touched.

## Left to the builder

- How the CI job reads the blocks out of the README, for example markers around them.
- Where the README and project-page test lives.
