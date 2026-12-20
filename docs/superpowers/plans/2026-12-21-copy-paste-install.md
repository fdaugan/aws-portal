# Copy-paste install, and the first release — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install AWS Portal by pasting a block from the README or the project page, with nothing to edit, then
publish release 0.1.0.

**Architecture:** The release archive loses the version in its name (`aws-portal.tar.gz`, top folder
`aws-portal/`), so `releases/latest/download/aws-portal.tar.gz` always names the latest one. The README carries the
blocks between markers; a small script reads them out, for a test that keeps the README and the project page in step
and for a CI job that runs them as written against each published release.

**Tech Stack:** Node 24 TypeScript scripts (`node scripts/x.ts`), Vitest, GitHub Actions, sh and PowerShell.

**Spec:** `docs/superpowers/specs/2026-12-20-copy-paste-install-design.md`

## Global Constraints

- Work on `main`; no feature branch. The remote is `public` (`fdaugan/aws-portal`).
- No pipe into a shell, and no placeholder to edit, in any block.
- `install.sh` and `install.ps1` do not change.
- The blocks, exactly (README, project page and CI all use these):

  `install-sh`
  ```sh
  cd "$(mktemp -d)"
  curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
  tar -xzf aws-portal.tar.gz
  aws-portal/install.sh
  ```
  `install-powershell`
  ```powershell
  cd (New-Item -Type Directory "$env:TEMP\aws-portal-$(Get-Random)")
  curl.exe -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
  tar -xzf aws-portal.tar.gz
  powershell -ExecutionPolicy Bypass -File aws-portal\install.ps1
  ```
  `uninstall-sh` and `uninstall-powershell`: the same, with ` --uninstall` / ` -Uninstall` appended to the last line.
- `aws portal` is not in the blocks: a second paste (upgrade) must not start a second server. The text after the
  blocks says to start it with `aws portal`.
- Release version 0.1.0, tag `v0.1.0`, published only after the final review's fixes are committed.
- Never touch `~/.aws`: local runs of the blocks set `AWS_CONFIG_FILE` and `XDG_DATA_HOME` to a scratch folder.

## Review Focus

1. Windows PowerShell 5.1 running the block as pasted (`curl` is an alias there, scripts are blocked by default,
   `tar` must be the system one) should install: Task 3's `install-check` job runs it on `windows-latest` with
   `shell: powershell`.
2. `releases/latest` must resolve to the new release (not a draft or a prerelease): Task 3's job downloads through
   that address after the release job.
3. The project page's Copy button copies `innerText` of the `<code>`: entities (`&quot;`, `&lt;`), `\` and `$` must
   come out as the README's text: Task 2's test decodes the page's blocks and compares them to the README's.
4. Every entry of the archive must be under `aws-portal/` (no AppleDouble `._` files, no versioned folder): Task 1's
   listing check fails on any other entry.
5. The uninstall block must remove what the install block installed (same default folder): Task 3's job runs the
   uninstall block after the install block and checks the `[plugins]` line and the folder are gone.

---

### Task 1: The archive without the version in its name

**Files:**
- Modify: `scripts/package.ts:1-18` (header comment, `name`, `archive`)
- Modify: `.github/workflows/ci.yml` (linux job: a step after "Browser tests"; release job: the upload path)
- Modify: `README.md:439` (development table line on `npm run package`)

**Interfaces:**
- Produces: `release/aws-portal.tar.gz`, top folder `aws-portal/`, holding `install.sh`, `install.ps1`,
  `aws_sessions/` (with `web/index.html`), `licenses/` and `README.txt` (first line `AWS Portal <version>`).

- [ ] **Step 1: Write the listing check** (the CI step's script, run locally with a scratch file for the listing)

```sh
npm run package
tar -tzf release/aws-portal.tar.gz > "$LISTING"
grep -qx 'aws-portal/install.sh' "$LISTING"
grep -qx 'aws-portal/install.ps1' "$LISTING"
grep -qx 'aws-portal/aws_sessions/web/index.html' "$LISTING"
if grep -v '^aws-portal/' "$LISTING"; then echo "::error::entries outside aws-portal/"; exit 1; fi
```

(No `! cmd` for checks in this plan: `set -e` ignores the failure of a negated command that isn't last.)

- [ ] **Step 2: Run it**

Expected: FAIL at `tar -tzf`, "Cannot open" / "No such file" (the archive is still `aws-portal-0.1.0.tar.gz`).

- [ ] **Step 3: In `scripts/package.ts`, name the folder `aws-portal` and the archive `aws-portal.tar.gz`**

The header comment says so, and that the version is in `README.txt`. `README.txt` keeps `AWS Portal ${version}`.

- [ ] **Step 4: Run the check again**

Expected: PASS; also `tar -xzOf release/aws-portal.tar.gz aws-portal/README.txt | head -1` prints `AWS Portal 0.1.0`.

- [ ] **Step 5: CI and README**

- linux job, after "Browser tests": step `name: Release archive`, running Step 1's script with
  `LISTING="$RUNNER_TEMP/listing.txt"`.
- release job: `gh release create "$GITHUB_REF_NAME" release/aws-portal.tar.gz --verify-tag --title "$GITHUB_REF_NAME" --generate-notes`.
- README development table: `` `release/aws-portal.tar.gz` `` in place of `` `release/aws-portal-<version>.tar.gz` ``.

- [ ] **Step 6: Commit**

```bash
git add scripts/package.ts .github/workflows/ci.yml README.md
git commit -m "feat: the release archive is aws-portal.tar.gz, so the latest release has a fixed address"
```

### Task 2: The install blocks in the README and on the project page

**Files:**
- Create: `scripts/install-blocks.ts`, `scripts/install-blocks.test.ts`
- Modify: `vite.config.ts` (`test.include` gains `'scripts/**/*.test.ts'`)
- Modify: `README.md:107-131` (From a release)
- Modify: `site/index.html:241-271` (Install section), `site/app.js:266-275` (the tour's Install chapter)

**Interfaces:**
- Produces, in `scripts/install-blocks.ts`:
  - `export const BLOCK_NAMES = ['install-sh', 'install-powershell', 'uninstall-sh', 'uninstall-powershell'] as const`
  - `export type BlockName = (typeof BLOCK_NAMES)[number]`
  - `export function installBlocks(markdown: string): Record<BlockName, string>`: the body of the fenced block on
    the line after each `<!-- block: <name> -->` marker, without its fences, lines joined with `\n` (CRLF read as
    LF), no trailing newline. Throws an `Error` naming the first missing block.
  - Run as `node scripts/install-blocks.ts <name>`: prints that block of the repository's `README.md` (found from the
    script's own location) and a newline; an unknown or missing name prints `install-blocks: …` to stderr and exits
    1. Runs only when it is the script node started (compare `import.meta.url` with
    `pathToFileURL(process.argv[1]).href`), so the test can import it.
- Project page: `<code data-block="install-sh">` and `<code data-block="install-powershell">`.

- [ ] **Step 1: Write the failing tests** in `scripts/install-blocks.test.ts`, and add the include to `vite.config.ts`

```ts
const root = new URL('..', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
const fence = (name: string, lang: string, body: string) => `<!-- block: ${name} -->\n\`\`\`${lang}\n${body}\n\`\`\`\n`
const all = (body: string) => BLOCK_NAMES.map((n) => fence(n, 'sh', `${body} ${n}`)).join('\n')

describe('installBlocks', () => {
  it('reads the block after each marker, without its fences', () => {
    expect(installBlocks(all('echo'))['install-powershell']).toBe('echo install-powershell')
    expect(installBlocks(all('a\nb'))['uninstall-sh']).toBe('a\nb uninstall-sh')
  })
  it('reads a README checked out with Windows line ends', () => {
    expect(installBlocks(all('a\nb').replaceAll('\n', '\r\n'))['install-sh']).toBe('a\nb install-sh')
  })
  it('names a missing block', () => {
    expect(() => installBlocks(fence('install-sh', 'sh', 'x'))).toThrow(/install-powershell/)
  })
})

describe('the install commands', () => {
  const readme = installBlocks(read('README.md'))
  it('are ready to paste, in the README', () => {
    expect(readme['install-sh']).toBe(INSTALL_SH)                 // the Global Constraints text, verbatim
    expect(readme['install-powershell']).toBe(INSTALL_POWERSHELL) // idem
  })
  it('uninstall with the same commands and the option on the installer line', () => {
    expect(readme['uninstall-sh']).toBe(`${INSTALL_SH} --uninstall`)
    expect(readme['uninstall-powershell']).toBe(`${INSTALL_POWERSHELL} -Uninstall`)
  })
  it('are the same on the project page, once its HTML is decoded', () => {
    // every <code data-block="NAME">…</code> of site/index.html, with &lt; &gt; &quot; &#39; &amp; decoded
    expect(pageBlocks(read('site/index.html'))).toEqual({
      'install-sh': readme['install-sh'],
      'install-powershell': readme['install-powershell'],
    })
  })
  it('no page names a versioned archive any more', () => {
    for (const file of ['README.md', 'site/index.html', 'site/app.js']) {
      expect(read(file)).not.toMatch(/aws-portal-(<version>|&lt;version&gt;|\d)/)
    }
  })
})
```

- [ ] **Step 2: Run them**

Run: `npx vitest run scripts/install-blocks.test.ts`
Expected: FAIL, the module `./install-blocks.ts` does not exist.

- [ ] **Step 3: Implement `installBlocks` and the command in `scripts/install-blocks.ts`**

- [ ] **Step 4: Run them again**

Expected: the three `installBlocks` tests PASS; the README and project page tests FAIL (no markers yet, old names).

- [ ] **Step 5: README, From a release**

In place of the download line and the two old blocks: one sentence saying the block downloads the latest release
with `curl` into a new empty folder, extracts it and runs the installer; **macOS · Linux** with the `install-sh`
marker and block; **Windows** (Windows PowerShell 5.1 or PowerShell 7; Windows 10 and later come with `curl.exe`
and `tar`) with the `install-powershell` marker and block; then "Then start it with `aws portal`. Paste the same
block again to upgrade." and a `<details><summary><b>Uninstall</b></summary>` holding one sentence (it keeps a copy
of your config from before) and the two uninstall blocks with their markers. "What the installer does" stays.

- [ ] **Step 6: Project page**

- Install section: the lead keeps the CLI requirement, then "Paste this in a terminal: it downloads the latest
  release into a new empty folder and runs the installer." The two panels hold the two install blocks in
  `<code data-block="…">`, HTML-escaped. The fine print: start it with `aws portal`; paste it again to upgrade;
  `--uninstall` (`-Uninstall` on Windows) at the end of the last line takes it back out, keeping a copy of your
  config from before.
- Tour, Install chapter: `say('Install in one minute', 'Paste one block: it downloads the latest release and runs the installer. It needs only the AWS CLI v2.')`,
  then one `type()` per line of the `install-sh` block in place of the two old ones; `duration` 22000 → 30000
  (typing takes about 50 ms a character).

- [ ] **Step 7: Run the tests, the type check, and look at the page**

Run: `npx vitest run scripts/install-blocks.test.ts && npm run -s typecheck`
Expected: PASS. Then `python3 -m http.server -d site` and a headless browser (outside requests blocked): the Install
section shows both blocks, its Copy button copies the `install-powershell` text exactly, the tour's Install chapter
fits its progress bar. Delete the screenshots after.

- [ ] **Step 8: Commit**

```bash
git add scripts/install-blocks.ts scripts/install-blocks.test.ts vite.config.ts README.md site/index.html site/app.js
git commit -m "feat: install by pasting one block from the README or the project page, with nothing to edit"
```

### Task 3: CI runs the README's blocks against each release

**Files:**
- Modify: `.github/workflows/ci.yml` (new job `install-check`; the header comment)
- Modify: `README.md` (the **Releases.** paragraph of the development section)

**Interfaces:**
- Consumes: `node scripts/install-blocks.ts <name>` (Task 2); `release/aws-portal.tar.gz` (Task 1).

- [ ] **Step 1: Rehearse the blocks on the local archive**, in a scratch folder `$S`, never `~/.aws`

```sh
export AWS_CONFIG_FILE="$S/config" XDG_DATA_HOME="$S/data"
for b in install-sh uninstall-sh; do
  node scripts/install-blocks.ts $b | sed "s#https://github.com/[^ ]*#file://$PWD/release/aws-portal.tar.gz#" > "$S/$b"
done
sh -e "$S/install-sh"; grep -x 'portal = aws_sessions' "$AWS_CONFIG_FILE"
sh -e "$S/uninstall-sh"
if grep -q aws_sessions "$AWS_CONFIG_FILE"; then echo "still loaded"; exit 1; fi
test ! -e "$S/data/aws-portal"
```

Expected: "Installed in …/data/aws-portal/aws_sessions", the config line, then "Removed …/aws_sessions"; the line and
the folder are gone. (A rehearsal: the URL is swapped only here, never in CI.)

- [ ] **Step 2: Add the job**

```yaml
  install-check:
    name: Install from the README (${{ matrix.os }})
    needs: release
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
    runs-on: ${{ matrix.os }}
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - uses: actions/setup-node@v5
        with:
          node-version: 24
      - name: Install block
        if: runner.os != 'Windows'
        run: |
          node scripts/install-blocks.ts install-sh > "$RUNNER_TEMP/install.sh"
          sh -e "$RUNNER_TEMP/install.sh"
          grep -qx 'portal = aws_sessions' ~/.aws/config
      - name: Uninstall block
        if: runner.os != 'Windows'
        run: |
          node scripts/install-blocks.ts uninstall-sh > "$RUNNER_TEMP/uninstall.sh"
          sh -e "$RUNNER_TEMP/uninstall.sh"
          if grep -q aws_sessions ~/.aws/config; then echo "::error::the config still loads aws_sessions"; exit 1; fi
          test ! -e ~/.local/share/aws-portal
      - name: Install block (Windows PowerShell 5.1, as pasted)
        if: runner.os == 'Windows'
        shell: powershell
        run: |
          Invoke-Expression (node scripts/install-blocks.ts install-powershell | Out-String)
          if ($LASTEXITCODE) { exit $LASTEXITCODE }
          if (-not (Select-String -LiteralPath "$HOME\.aws\config" -Pattern '^portal = aws_sessions$' -Quiet)) { throw 'no portal line in the config' }
      - name: Uninstall block (Windows PowerShell 5.1, as pasted)
        if: runner.os == 'Windows'
        shell: powershell
        run: |
          Invoke-Expression (node "$env:GITHUB_WORKSPACE\scripts\install-blocks.ts" uninstall-powershell | Out-String)
          if ($LASTEXITCODE) { exit $LASTEXITCODE }
          if (Select-String -LiteralPath "$HOME\.aws\config" -Pattern 'aws_sessions' -Quiet) { throw 'the config still loads aws_sessions' }
          if (Test-Path "$env:LOCALAPPDATA\aws-portal") { throw 'the install folder is still there' }
```

The header comment adds: after the release, the README's install and uninstall blocks run as written on Linux,
macOS and Windows.

- [ ] **Step 3: Check the workflow parses**

Run: `ruby -ryaml -e 'w = YAML.load_file(".github/workflows/ci.yml"); j = w["jobs"]["install-check"]; puts j["needs"], j["strategy"]["matrix"]["os"]'`
Expected: `release`, then the three systems.

- [ ] **Step 4: README, Releases paragraph**

Adds: then the README's install and uninstall blocks run as written, on Linux, macOS and Windows, against the
published release.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/ci.yml README.md
git commit -m "ci: after each release, run the README's install and uninstall blocks on Linux, macOS and Windows"
```

### Task 4: Release 0.1.0 (after the final review's fixes are committed)

- [ ] **Step 1: Full suite**

Run: `npm run -s typecheck && npm test && npm run test:e2e`
Expected: all pass.

- [ ] **Step 2: Push main and wait for CI**

Run: `git push public main`, then `gh run watch` on the new CI run.
Expected: the pre-push guard passes; CI success, including the new "Release archive" step.

- [ ] **Step 3: Tag and push**

Run: `git tag -a v0.1.0 -m v0.1.0 && git push public v0.1.0`, then watch that tag's CI run.
Expected: linux, windows, release and the three `install-check` jobs succeed;
`gh release view v0.1.0 -R fdaugan/aws-portal --json assets -q '.assets[].name'` prints only `aws-portal.tar.gz`.

- [ ] **Step 4: The real block on this Mac**

Task 3 Step 1's commands without the `sed` (the real `releases/latest` address), in a new scratch folder, with a
checksum of `~/.aws/config` taken before and compared after.
Expected: installed then removed in the scratch folder; `~/.aws/config` unchanged. Delete the scratch folder.
