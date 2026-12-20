<div align="center">

<img src="site/assets/logo.svg" alt="AWS Sessions logo" width="88" height="88">

# AWS Sessions

**Every AWS account you can reach. One keystroke away.**

A local portal for your IAM Identity Center sign-ins, served by the AWS CLI itself as `aws portal`.<br>
Favorites, a keyboard launcher, every session in one list, CLI profiles.<br>
Nothing to host, nothing else to install.

[![CI](https://github.com/fdaugan/aws-portal/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/fdaugan/aws-portal/actions/workflows/ci.yml)
[![Project page](https://img.shields.io/badge/project%20page-watch%20the%20tour-8957e5)](https://fdaugan.github.io/aws-portal/)
![AWS CLI v2](https://img.shields.io/badge/AWS%20CLI-v2-232f3e)
![Python 3.10+, bundled with the CLI](https://img.shields.io/badge/python-3.10%2B%2C%20bundled%20with%20the%20CLI-3776ab?logo=python&logoColor=white)
![Runs on macOS, Linux and Windows](https://img.shields.io/badge/runs%20on-macOS%20%7C%20Linux%20%7C%20Windows-555)

[**Watch the tour**](https://fdaugan.github.io/aws-portal/#tour) · [Features](#features) · [Install](#install) · [Guide](#guide) · [Security](#security) · [Development](#development)

</div>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/assets/shots/dark.webp">
  <img src="site/assets/shots/accounts.webp" alt="AWS Sessions in the look of the AWS console: favorites, recently opened accounts, and the organization's OU tree and tags in the side panel">
</picture>

## Features

Everything the IAM Identity Center portal does, and what it doesn't: your favorites, your tags, your links, the
keyboard, and every organization you sign in to.

<table>
<tr>
<td width="50%" valign="top">
<img src="site/assets/shots/roles.webp" alt="An account opened to its roles, each with Access keys and CLI profile links">
<h3>Every account, every role</h3>
Your accounts and roles, placed in the organization's OU tree. Click a role: the console opens signed in, in a
new tab. Or copy access keys for the terminal.
</td>
<td width="50%" valign="top">
<img src="site/assets/shots/launcher.webp" alt="The launcher, filtered on 'pay', with two accounts and their roles">
<h3>A launcher for the keyboard</h3>
<kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>/</kbd>, a few letters of a name, an ID or an OU, then <kbd>Enter</kbd>:
the role you used last opens. <kbd>→</kbd> lists the others.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="site/assets/shots/all-sessions.webp" alt="All sessions: the accounts of two organizations, one of them asking for a sign-in">
<h3>Every session in one list</h3>
Several organizations? <b>All sessions</b> lists their accounts side by side. A session that needs a sign-in
says so, with its own button.
</td>
<td width="50%" valign="top">
<img src="site/assets/shots/tags.webp" alt="The account list filtered on the tag prod">
<h3>Favorites, tags, colors, links</h3>
Star what you use, tag accounts and filter on a tag, give them a color and an icon, and keep links to the
console pages you open most.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="site/assets/shots/profiles.webp" alt="CLI profile sections for the favorites, ready to copy">
<h3>CLI profiles, ready to paste</h3>
<code>[profile …]</code> sections for one role or all your favorites, through your SSO session. Profiles you
already have are named, never repeated. Your config is never written.
</td>
<td width="50%" valign="top">
<img src="site/assets/shots/dark.webp" alt="The accounts of every session, in dark mode">
<h3>Light or dark, like the console</h3>
The look of the AWS console, in both themes. Your settings stay in your browser, with export and import to
move them.
</td>
</tr>
</table>

**And also:**

- The last permission set used in each account, so a click on the account opens it, and a default permission set
  for one-click console access.
- The OU path of each account, read from AWS Organizations or typed by hand, with an OU tree and search to filter
  the list.
- Sorting by name, account ID or usage.
- A display name, a color and an icon for each account, and a default region and service on top of a global
  default.
- Temporary access keys, as environment variables or in the credentials-file format.
- The official AWS icons, downloaded from AWS with one click (Settings → Service icons): on each link's service and
  in the service lists, and to pick as an account's icon.
- The AWS console's current, compact style: a light top bar, a toolbar with the side-panel button and the
  breadcrumbs, and the console's type, icons, buttons, fields, dialogs and messages (AWS's open-source Cloudscape
  design system).

## Install

You need:

- **The AWS CLI v2**, with Python 3.10 or later, which every official installer since 2.12.2 bundles
  (`aws --version` shows it). The server runs inside the CLI, on its Python and its AWS SDK (botocore): no
  `pip install`.
- **An IAM Identity Center session** in `~/.aws/config` (`aws configure sso`). Both `[sso-session …]` sections and
  legacy profiles with `sso_start_url` are read.

No AWS credentials or portal cookie are needed: the app uses the SSO access token the CLI keeps in
`~/.aws/sso/cache`.

### From a release

Paste one of these blocks in a terminal. It downloads the [latest release](https://github.com/fdaugan/aws-portal/releases/latest)
with `curl` into a new empty folder, extracts it and runs the installer.

**macOS · Linux**

<!-- block: install-sh -->
```sh
cd "$(mktemp -d)" &&
curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz &&
tar -xzf aws-portal.tar.gz &&
sh aws-portal/install.sh
```

**Windows** (Windows PowerShell 5.1 or PowerShell 7; Windows 10 and later come with `curl.exe` and `tar`)

<!-- block: install-powershell -->
```powershell
cd (New-Item -Type Directory "$env:TEMP\aws-portal-$(Get-Random)")
curl.exe -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
tar -xzf aws-portal.tar.gz
powershell -ExecutionPolicy Bypass -File aws-portal\install.ps1
```

Then start it with `aws portal`. Paste the same block again to upgrade.

If `curl` can't reach GitHub, set `HTTPS_PROXY` first when you are behind a proxy (`curl` doesn't use the system's
proxy settings), or download `aws-portal.tar.gz` from the
[latest release](https://github.com/fdaugan/aws-portal/releases/latest) with your browser, then run the block's last
two lines in the folder that holds it.

<details>
<summary><b>Uninstall</b></summary>

The same commands, with `--uninstall` (`-Uninstall` on Windows) on the installer's line. It takes the `[plugins]`
lines and the files back out, keeping a copy of your config from before.

<!-- block: uninstall-sh -->
```sh
cd "$(mktemp -d)" &&
curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz &&
tar -xzf aws-portal.tar.gz &&
sh aws-portal/install.sh --uninstall
```

<!-- block: uninstall-powershell -->
```powershell
cd (New-Item -Type Directory "$env:TEMP\aws-portal-$(Get-Random)")
curl.exe -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz
tar -xzf aws-portal.tar.gz
powershell -ExecutionPolicy Bypass -File aws-portal\install.ps1 -Uninstall
```

</details>

<details>
<summary><b>What the installer does</b></summary>

`install.sh` copies the package to `~/.local/share/aws-portal` (`--dir` picks another folder), then adds the two
`[plugins]` lines with `aws configure set`. If another plugin already sets the plugin folder, it adds its own
folder to that setting (the CLI takes a `:`-separated list) instead of replacing it. It then checks that the CLI
still works and knows `aws portal`, and takes everything back out if not. Running it again upgrades.
`./install.sh --uninstall` removes the lines and the files, keeping the config from before as
`~/.aws/config.aws-portal-backup-<time>`.

The installer refuses, and changes nothing, when the CLI's Python is older than 3.10, when another copy of
`aws_sessions` is already on the plugin path (a checkout set up as in [From source](#from-source): remove that line
first), or when the `[plugins]` section holds entries the CLI v2 has been ignoring, which a plugin folder would
switch on.

`install.ps1` does the same in PowerShell, into `%LOCALAPPDATA%\aws-portal`, with `;` between plugin folders.
`-ExecutionPolicy Bypass` lets that one run start an unsigned script, which Windows blocks by default; `-Uninstall`
and `-Dir` match `--uninstall` and `--dir`.

</details>

### From source

Building the web app needs Node.js 24 or later.

```sh
git clone https://github.com/fdaugan/aws-portal.git
cd aws-portal
npm ci
npm run build
aws configure set plugins.cli_legacy_plugin_path "$PWD/python"
aws configure set plugins.portal aws_sessions
aws portal
```

The two `aws configure set` lines add a `[plugins]` section to `~/.aws/config`, once. The first tells the CLI
where to find the code, the second which package to load; the command name, `aws portal`, comes from the package.

> [!IMPORTANT]
> Every `aws` command then loads the plugin from this folder. If the folder moves or is deleted, every `aws`
> command fails with `No module named 'aws_sessions'` until you fix the path or delete both lines. Deleting them
> is the only way to remove it: an empty value breaks the CLI too.

### First start

`aws portal` prints an unlock link, `http://127.0.0.1:47820/unlock#…`, and opens it in your default browser.
Opening it once lets that browser use the app; bookmark `http://127.0.0.1:47820/` afterwards. The link stays
valid across restarts. To use the app from another browser, open the link printed at start there too.
<kbd>Ctrl</kbd>+<kbd>C</kbd> stops it.

> [!TIP]
> No SSO session at hand? `aws portal --fake` runs on built-in fake sessions and accounts, and makes no AWS call.

| Command | What it does |
|---|---|
| `aws portal` | The server on port 47820, serving the web app (in a checkout, the last build). |
| `aws portal --no-open` | Same, without opening the browser. |
| `aws portal --fake` | Built-in fake sessions and accounts. The server makes no AWS call; opening a console only lands on the AWS sign-in page. |
| `aws portal help` | All the options. |
| `AWS_SESSIONS_PORT=<port> aws portal` | Another port. Your settings belong to the port: see [Where your data lives](#where-your-data-lives). |

## Guide

<details>
<summary><b>Sessions and sign-in</b></summary>

- **Session**: the **Session** menu in the top bar lists your SSO sessions with their status; the choice is
  remembered. An expired session shows **Sign in**, which runs `aws sso login` for it; the browser page that the
  CLI opens is where you approve. A session that renews itself (an `sso-session` sign-in) shows **Valid** until
  your IAM Identity Center session ends; its tooltip gives the expiry of the current access token, and the page
  checks again as that time comes, so a renewal shows without a reload. A legacy profile's sign-in, which cannot
  renew, counts down instead.
- **User name**: next to the session, the user name of the session. AWS gives it as the session name of your
  roles, so the app reads it once per visit through one of them (STS `GetCallerIdentity`) and remembers it.
- **All sessions**: with two SSO sessions or more, the session menu offers **All sessions**, one list of the
  accounts of every session (off until you pick it; picking a session ends it). Each account names its session,
  the filter matches session names, and the side panel's tree starts with one node per session. A session that
  needs a sign-in gets its own notice with **Sign in**. The top bar's status and user name, and Settings →
  Organization, stay on the last session picked.

</details>

<details>
<summary><b>Finding an account</b></summary>

- **Filter**: type in the filter under the page title (name, account ID or OU), or pick an OU in the side panel;
  the breadcrumbs in the toolbar under the top bar widen the OU filter again. While filtering, Favorites and
  Recently opened are hidden.
- **Side panel**: the menu button at the start of the toolbar shows or hides it (as does **‹** in the panel's
  header). On a wide screen the panel sits beside the page and your choice is remembered; on a narrow one it opens
  over the page.
- **Account icon**: pencil icon → **Choose icon**. The **AWS** tab offers the AWS icons once downloaded (search
  "storage", "security", "lambda"…); the icon then fills the account's avatar. **Material** offers the Material
  Design Icons, on the account's color. In a browser without the AWS icons, the account shows its initials.
- **Tags**: your own labels on an account (pencil icon → Tags; <kbd>Enter</kbd> adds one). They show under the
  account's name, the filter matches them, and the side panel lists them with their counts: a click filters on
  one, a second click (or the ✕ next to the filter) ends it.
- **Account list**: the browser keeps the last list read, so the page shows it at once. It is read again (one AWS
  call per account) when it is more than an hour old, when the session needs a sign-in, or with the list's
  **Refresh** button; the list's header says how old it is.

</details>

<details>
<summary><b>The keyboard launcher</b></summary>

<kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on a Mac), <kbd>/</kbd> outside a text field, or the
magnifier in the top bar opens "Open an account". With no text it lists the recently opened (with their role)
and the favorites; type part of a name, an account ID, an OU path or a tag (every word must match).

| Key | Action |
|---|---|
| <kbd>↑</kbd> <kbd>↓</kbd> | Move. |
| <kbd>Enter</kbd> | Open the console with the role shown (on an account without a role to use, list its roles). |
| <kbd>→</kbd> | List the account's roles. |
| <kbd>←</kbd> | Go back. |
| <kbd>Esc</kbd> | Close. |

It covers the same accounts as the list, so every session in **All sessions**.

</details>

<details>
<summary><b>Opening the console</b></summary>

- **One click**: click an account's name. It opens the permission set used last, else the default permission set
  (Settings), else the only one. Otherwise the roles are shown; click one. The arrow before an account always
  shows its roles, each with an **Access keys** link for temporary access keys.
- **Region and service**: the account's own defaults (pencil icon) win over the global ones (Settings). A service
  can be picked from the list or typed as a console path, for example `cloudwatch/home#dashboards`. Once the AWS
  icons are downloaded, the service lists show each service's icon.
- **Links**: console pages saved on an account (pencil icon → Links): a label, then a service picked from the
  suggestions as you type, a console path (`cloudwatch/home#dashboards`) or a console URL copied from the address
  bar, which is turned into its path and region. A link can have its own region and role; otherwise it uses the account's default region and
  one-click role. Links show under the account's name and on its favorite card; when no role applies, a click
  lists the account's roles to open the page with.
- **Service icons**: links can show the official icon of their AWS service. The icons are AWS's
  [Architecture Icons](https://aws.amazon.com/architecture/icons/) and don't come with the app. Settings → Service
  icons → **Download from AWS** has `aws portal` fetch AWS's current icon package from that page (about 14 MB) and
  keep the 16-pixel icon of every service and category (about 330 icons). Where AWS's site is blocked, download and
  unzip the package yourself, then pick its folder with **Choose a folder**: the browser may ask to "upload" the
  files, but they stay on your machine and the page only reads them. The icons are kept in this browser, outside
  the settings (Export doesn't include them). **Remove** takes them out. Links to services outside the app's list
  keep their look.

</details>

<details>
<summary><b>Switching accounts in the console</b></summary>

The console is opened through the AWS federation endpoint with the role's temporary credentials. AWS refuses
that sign-in while the browser holds a console session for another account ("You must first log out before
logging into a different AWS account").

So, with **Sign out of the current console session before opening another account** (Settings → Defaults, off by
default), the new tab first visits the console sign-out page, then about 1.5 s later the sign-in URL, and a click
always lands in the chosen account. This signs out console tabs that are already open. Turn it on if a console
tab shows that message; leave it off if you use the console's multi-session mode, or only ever work in one
account at a time. Settings saved in your browser keep the value they had.

</details>

<details>
<summary><b>CLI profiles and access keys</b></summary>

**CLI profile** next to a role's **Access keys**, or **CLI profiles** on the Favorites panel (each favorite with
its one-click role), shows `[profile …]` sections to paste into `~/.aws/config`: they sign in through the
session's `sso-session` section (or its start URL for a legacy profile's sign-in), with the account's default
region.

The app reads the profiles already in your config (their names, accounts and roles, nothing else) to name an
existing one instead of repeating it, and to never reuse a name (a repeated profile stops every `aws` command). It
never writes the config.

</details>

<details>
<summary><b>OU paths</b></summary>

Settings → Organization → **Detect** finds the management account, and the Identity Center delegated
administrator if there is one. Choose which of the two reads the organization, and with which permission set.
The OU tree then fills in.

Detect, then reading the OU paths, walks the organization one OU at a time, as Organizations allows: the progress
(OUs read and still to read, accounts placed) shows in Settings and under the side panel's header.

An account's OU path can also be typed by hand (pencil icon); it replaces the one read from AWS.

</details>

<details>
<summary><b>Settings, look and messages</b></summary>

- **Settings** (gear in the top bar): **Save** applies the visual mode and the defaults you changed, **Close**
  drops them. The Organization and Backup buttons act right away.
- **Visual mode**: Settings → Visual mode: Browser default (your system's light or dark preference), Light or
  Dark.
- **Messages** appear at the top of the page: confirmations close after five seconds, errors stay until you
  dismiss them. **Copy** buttons say "Copied" right next to them.

</details>

## Security

The server can mint credentials for every account you can reach, so it only answers the browser you unlocked.

- **Local only.** It listens on `127.0.0.1`, and checks the host and origin of every request.
- **Unlocked browsers only.** A random secret, in the link printed at start, unlocks a browser. Other pages and
  programs get nothing.
- **Your files stay yours.** It never writes `~/.aws/config` or `~/.aws/credentials`, and renews SSO tokens like
  the CLI.
- **No server, no tracking.** Settings live in your browser. The page talks to your machine only; your machine
  talks to AWS.

```mermaid
flowchart LR
    browser["Your browser<br/>the page and your settings"]
    portal["aws portal<br/>inside the AWS CLI, on 127.0.0.1"]
    aws["AWS<br/>IAM Identity Center, Organizations, sign-in"]
    console["AWS console<br/>in a new tab, signed in"]
    browser -- "requests carry the secret" --> portal
    portal -- "your SSO token" --> aws
    browser -- "opens" --> console
```

<details>
<summary><b>The security model in detail</b></summary>

- It listens on `127.0.0.1` only.
- It rejects any `Host` other than `127.0.0.1:<port>` (`localhost:<port>` is redirected), which blocks
  DNS-rebinding pages.
- `/api` requests with a foreign `Origin`, or a `Sec-Fetch-Site` other than `same-origin` / `none`, are rejected.
  `POST` bodies must be `application/json`, and the server never answers CORS preflights, so other sites cannot
  post to it.
- Every `/api` route except `/api/unlock` needs the secret in the `X-AWS-Sessions-Key` header, compared in
  constant time. The checks are bound to the API routes, so a differently spelled path (`/%61pi/…`) gets them too,
  and absolute-form request targets are refused. Other local programs, containers or VMs that can reach the port,
  but cannot read your secret file, get `401`.
- The secret is not a cookie: browsers send `127.0.0.1` cookies to every port, so any other local web server you
  opened (a container's, say) would receive it. Kept in the app's own `localStorage`, it is out of reach of other
  ports. A custom header also forces a CORS preflight on cross-origin requests, which the server never answers.
- Responses from `/api` are `Cache-Control: no-store`. Credentials, sign-in tokens and sign-in URLs are never
  logged.
- Besides AWS's APIs and sign-in, the server makes one other request, and only on a click on **Download from AWS**:
  it reads `https://aws.amazon.com/architecture/icons/` and downloads the icon package it links to on
  `d1.awsstatic.com`, 50 MB at most. Redirects are followed only to those two sites, over HTTPS. It keeps only the
  16-pixel SVG icons (32 KB at most each, however large an entry claims to be), and the page shows them as images,
  never as page markup.

Anything that can read your home directory can already read the SSO token cache, so the secret file adds no new
exposure.

</details>

### Where your data lives

- **Browser `localStorage`**, under the key `aws-sessions:settings` for the origin `http://127.0.0.1:47820`:
  favorites, recents, names, colors, icons, defaults, the chosen session, the OU reader choice, the OU paths and
  the account lists read. The AWS icons, once downloaded, are under their own key, `aws-sessions:service-icons`
  (about 0.9 MB). If the browser can't store a change (its storage for the page full or unavailable), the page
  says so at once, with a button to download the settings.
  Storage is per origin, so a different port or host (including `localhost`, which is
  redirected, and the dev server on 47821) starts empty. Use **Settings → Backup → Export / Import** to move
  settings. Nothing about your settings is stored on the server. If the stored settings cannot be read (corrupt,
  or written by a newer version), the app starts from defaults, keeps the unreadable text under its own
  `aws-sessions:settings:corrupt:<time>` key and says so, with a button to download it.
- **`~/.config/aws-sessions/secret`** (or `$XDG_CONFIG_HOME/aws-sessions/secret`): a random secret, created on
  first start, directory mode `0700`, file mode `0600`. On Windows it is in `%USERPROFILE%\.config\aws-sessions`,
  private through the profile's permissions. The unlock link carries it, and the browser keeps it in the app's
  `localStorage` (`aws-sessions:access-key`), which no other port can read. It is not part of exported settings.
  Delete the file to lock out every browser; the next start creates a new one and prints a new link.
- **`~/.aws/sso/cache`**: the CLI's SSO token cache. The app reads it and, like the CLI, refreshes a token about to
  expire when the cache holds a refresh token, writing the refreshed token back (mode `0600`). It never writes
  `~/.aws/config` or `~/.aws/credentials`. From `~/.aws/config` it reads the SSO sessions, and for **CLI
  profiles** the names of the profiles with the account and role of SSO ones.

## About the CLI plugin

> [!WARNING]
> AWS calls plugin support in CLI v2 "completely provisional": a CLI upgrade may break `aws portal`.

> [!CAUTION]
> `aws portal --debug` turns on the CLI's own wire logging, which prints SSO tokens and role credentials. Use it
> only to troubleshoot.

- Once the two `[plugins]` lines are in place, every `aws` command loads the plugin; adding the command costs a
  few milliseconds and loads nothing of the server. A failure inside the package itself only prints a one-line
  warning, and other commands keep working.
- The CLI's own Python may trust no system certificates. The server uses the CLI's certificate bundle, or
  `AWS_CA_BUNDLE` / `ca_bundle` when set, for the console sign-in call, as botocore does for the AWS APIs.
- With a CLI whose Python can be run directly, such as Homebrew's, the server also starts without the plugin
  lines: `PYTHONPATH=python "$(brew --prefix awscli)/libexec/bin/python" -m aws_sessions`.

## Development

The web app is Vue 3, Vuetify, Pinia and TypeScript, built with Vite. The server is plain Python (the standard
library and the CLI's botocore), running inside the AWS CLI. Tests use Vitest, Python's `unittest` and
Playwright.

| Command | What it does |
|---|---|
| `npm start` / `npm run start:fake` | Build the web app, then `aws portal` (with `--fake`). |
| `npm run dev` / `npm run dev:fake` | `aws portal --dev` plus the Vite dev server on `http://127.0.0.1:47821`, which reloads the web app as you edit it (open the printed unlock link yourself). Restart it after changing the Python code. |
| `npm test` | Tests of the web app, then of the server (`npm run test:py`, any Python 3.10 or later). |
| `npm run test:e2e` | Browser tests (Playwright, in `e2e/`): builds the web app, starts the server in fake mode on port 47840 with its own secret and config, and drives Chromium. The tests never reach the internet: opened tabs are recorded, not loaded. Once: `npx playwright install chromium`. |
| `npm run typecheck` | Type checks for the web app, the build scripts and the browser tests. |
| `npm run package` | The release archive, `release/aws-portal.tar.gz`: the server with the built web app inside it, the installers and the licenses of what the web app bundles. |
| `npm run site:capture` | Records the screens of the project page (`site/`) from the fake mode, with Playwright: `site/assets/shots/` and the position of what the tour points at, in `site/assets/shots.js`. Preview the page with `python3 -m http.server -d site`. |

**Continuous integration.** GitHub Actions (`.github/workflows/ci.yml`) runs the type checks and all the tests on
Linux, for every push to `main` and every pull request, and the server and `install.ps1` tests on Windows, with
PowerShell 7 and Windows PowerShell 5.1. The runners come with the AWS CLI v2, which the installer tests use on
scratch config files; no test reaches AWS.

**Releases.** Pushing a `v<version>` tag that matches `package.json` builds the release archive and publishes it
as a GitHub release. Then the README's install and uninstall blocks run as written, on Linux, macOS and Windows,
against the published release.

**Project page.** `.github/workflows/pages.yml` publishes `site/` to GitHub Pages when it changes on `main`.

## Credits

- The favicon (`public/favicon.svg`) is original artwork for this app: a user with a "+", on the red AWS uses for
  its security services. It is not AWS's IAM Identity Center icon.
- [Inter](https://rsms.me/inter/), under the SIL Open Font License 1.1, bundled through
  [Fontsource](https://fontsource.org/): the app loads no font from the network. It stands in for the console's
  own font (Amazon Ember), which the app names first and uses only if it is installed on your machine.
- Colors, sizes and spacing from the AWS console's current look, Cloudscape's "one-theme" (the open-source
  [Cloudscape design system](https://cloudscape.design/), Apache-2.0).
- Icons: artwork of the [Cloudscape](https://cloudscape.design/) icons, Copyright Amazon.com, Inc. or its
  affiliates, under the Apache License 2.0, copied into `src/plugins/aws-icons.generated.ts`; the License and the
  package's NOTICE are in `licenses/cloudscape-components/`. To refresh them, install
  `@cloudscape-design/components` outside this repository, then run
  `node scripts/vendor-cloudscape-icons.ts <path to that package>`; the icons it copies are listed in
  `src/plugins/aws-icon-names.ts`. Icons chosen for accounts come from
  [Material Design Icons](https://pictogrammers.com/library/mdi/).
- AWS's [Architecture Icons](https://aws.amazon.com/architecture/icons/) are not part of this repository or its
  releases: each user downloads their own copy from AWS, under AWS's terms.

<sub>An independent project, not affiliated with or endorsed by Amazon Web Services. AWS and related marks are
trademarks of Amazon.com, Inc. or its affiliates. The screens show made-up accounts.</sub>
