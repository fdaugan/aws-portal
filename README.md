# AWS Sessions

A local web app that does what the AWS IAM Identity Center portal does, using the
AWS CLI SSO session you already have, and adds:

- favorites and recent sessions (account + permission set);
- the last permission set used in each account, so a click on the account opens it;
- a default permission set for one-click console access;
- the OU path of each account, read from AWS Organizations or typed by hand, with an
  OU tree and search to filter the list;
- sorting by name, account ID or usage;
- a color, a display name and an icon for each account;
- a default region and service for each account, on top of a global default;
- temporary access keys (environment variables or credentials-file format).

It runs on `127.0.0.1` only. All settings are stored in your browser. It looks like the AWS
console in its current, compact style: a light top bar, a toolbar with the side-panel
button and the breadcrumbs, and the console's type, icons, buttons, fields, dialogs and
messages (AWS's open-source Cloudscape design system), in light or dark mode as your
system is set or as you choose in Settings.

## Requirements

- AWS CLI v2. The server runs inside it, on the Python and the AWS SDK (botocore) that
  come with the CLI: nothing else to install, no `pip install`. It needs a CLI whose
  Python is 3.10 or later, which every official installer since 2.12.2 bundles
  (`aws --version` shows it).
- At least one IAM Identity Center session configured in `~/.aws/config`
  (`aws configure sso`). Both `[sso-session …]` sections and legacy profiles with
  `sso_start_url` are read.
- Node.js 24 or later, only to build the web app from this repository.

No AWS credentials or portal cookie are needed: the app uses the SSO access token the
CLI keeps in `~/.aws/sso/cache`.

## Start it

From the root of this repository:

```sh
npm install
npm run build
aws configure set plugins.cli_legacy_plugin_path "$PWD/python"
aws configure set plugins.portal aws_sessions
aws portal
```

The two `aws configure set` lines add a `[plugins]` section to `~/.aws/config`, once.
The first tells the CLI where to find the code, the second which package to load; the
command name, `aws portal`, comes from the package. `aws portal help` describes its
options.

On start, `aws portal` prints an unlock link, `http://127.0.0.1:47820/unlock#…`, and
opens it in your default browser. Opening it once lets that browser use the app; bookmark
`http://127.0.0.1:47820/` afterwards. The link stays valid across restarts. To use the
app from another browser, open the link printed at start there too. Ctrl-C stops it.

| Command | What it does |
|---|---|
| `aws portal` | The server on port 47820, serving the last build. |
| `aws portal --no-open` | Same, without opening the browser. |
| `aws portal --fake` | Built-in fake sessions and accounts. The server makes no AWS call; opening a console only lands on the AWS sign-in page. |
| `npm start` / `npm run start:fake` | Build the web app, then `aws portal` (with `--fake`). |
| `npm run dev` / `npm run dev:fake` | `aws portal --dev` plus the Vite dev server on `http://127.0.0.1:47821`, which reloads the web app as you edit it (open the printed unlock link yourself). Restart it after changing the Python code. |
| `npm test` | Tests of the web app, then of the server (`npm run test:py`, any Python 3.10 or later). |
| `npm run test:e2e` | Browser tests (Playwright, in `e2e/`): builds the web app, starts the server in fake mode on port 47840 with its own secret and config, and drives Chromium. The tests never reach the internet: opened tabs are recorded, not loaded. Once: `npx playwright install chromium`. |
| `npm run typecheck` | Type checks for the web app, the build scripts and the browser tests. |
| `npm run package` | The release archive (below). |
| `npm run site:capture` | Records the screens of the project page (`site/`) from the fake mode, with Playwright: `site/assets/shots/` and the position of what the tour points at, in `site/assets/shots.js`. Preview the page with `python3 -m http.server -d site`. |

GitHub Actions (`.github/workflows/ci.yml`) runs the type checks and all the tests on Linux, for every push to
`main` and every pull request, and the server and `install.ps1` tests on Windows, with
PowerShell 7 and Windows PowerShell 5.1. The runners come with the AWS CLI v2, which the
installer tests use on scratch config files; no test reaches AWS. Pushing a `v<version>`
tag that matches `package.json` also builds the release archive and publishes it as a
GitHub release. `.github/workflows/pages.yml` publishes `site/` to GitHub Pages when it
changes on `main`.

`AWS_SESSIONS_PORT` changes the port. See below why that also changes where your
settings live.

### About the CLI plugin

- AWS calls plugin support in CLI v2 "completely provisional": a CLI upgrade may break
  `aws portal`.
- Once the two lines are in place, every `aws` command loads the plugin; adding the
  command costs a few milliseconds and loads nothing of the server. If this folder moves
  or is deleted, every `aws` command fails with `No module named 'aws_sessions'` until
  you fix the path or delete both lines. Deleting them is the only way to remove it: an
  empty value breaks the CLI too. A failure inside the package itself only prints a
  one-line warning, and other commands keep working.
- The CLI's own Python may trust no system certificates. The server uses the CLI's
  certificate bundle, or `AWS_CA_BUNDLE` / `ca_bundle` when set, for the console sign-in
  call, as botocore does for the AWS APIs.
- `aws portal --debug` turns on the CLI's own wire logging, which prints SSO tokens and
  role credentials. Do not use it outside troubleshooting.
- With a CLI whose Python can be run directly, such as Homebrew's, the server also starts
  without the plugin lines:
  `PYTHONPATH=python "$(brew --prefix awscli)/libexec/bin/python" -m aws_sessions`.

## Share it without Node

`npm run package` builds the web app, then `release/aws-portal-<version>.tar.gz`. The
archive holds the server with the built web app inside it, an installer and the licenses
of what the web app bundles. Whoever receives it needs only the AWS CLI v2:

```sh
tar -xzf aws-portal-<version>.tar.gz
cd aws-portal-<version>
./install.sh       # then: aws portal
```

`install.sh` copies the package to `~/.local/share/aws-portal` (`--dir` picks another
folder), then adds the two `[plugins]` lines with `aws configure set`. If another plugin
already sets the plugin folder, it adds its own folder to that setting (the CLI takes a
`:`-separated list) instead of replacing it. It then checks that the CLI still works and
knows `aws portal`, and takes everything back out if not. Running it again upgrades.
`./install.sh --uninstall` removes the lines and the files, keeping the config from before
as `~/.aws/config.aws-portal-backup-<time>`. The installer refuses, and changes nothing,
when the CLI's Python is older than 3.10, when another copy of `aws_sessions` is already on
the plugin path (a checkout set up as in "Start it": remove that line first), or when the
`[plugins]` section holds entries the CLI v2 has been ignoring, which a plugin folder would
switch on.

On Windows, `install.ps1` does the same in PowerShell (Windows PowerShell 5.1 or
PowerShell 7), into `%LOCALAPPDATA%\aws-portal`, with `;` between plugin folders. Windows 10
and later come with `tar`:

```powershell
tar -xzf aws-portal-<version>.tar.gz
cd aws-portal-<version>
powershell -ExecutionPolicy Bypass -File .\install.ps1    # then: aws portal
```

`-ExecutionPolicy Bypass` lets that one run start an unsigned script, which Windows
blocks by default; `-Uninstall` and `-Dir` match `--uninstall` and `--dir`. On Windows the
server keeps its secret in `%USERPROFILE%\.config\aws-sessions`, private through the
profile's permissions, and opens the unlock link with the default browser.

## Using it

- **Session**: the **Session** menu in the top bar lists your SSO sessions with their
  status; the choice is remembered. An expired session shows **Sign in**, which runs
  `aws sso login` for it; the browser page that the CLI opens is where you approve.
  A session that renews itself (an `sso-session` sign-in) shows **Valid** until your
  IAM Identity Center session ends; its tooltip gives the expiry of the current access
  token, and the page checks again as that time comes, so a renewal shows without a
  reload. A legacy profile's sign-in, which cannot renew, counts down instead.
  Next to it, the user name of the session: AWS gives it as the session name of your
  roles, so the app reads it once per visit through one of them (STS
  `GetCallerIdentity`) and remembers it.
- **Settings** (gear in the top bar): **Save** applies the visual mode and the defaults
  you changed, **Close** drops them. The Organization and Backup buttons act right away.
- **Visual mode**: Settings → Visual mode: Browser default (your system's light or dark
  preference), Light or Dark.
- **Find an account**: type in the filter under the page title (name, account ID or OU),
  or pick an OU in the side panel; the breadcrumbs in the toolbar under the top bar widen
  the OU filter again. While filtering, Favorites and Recently opened are hidden. The
  menu button at the start of the toolbar shows or hides the side panel (as does **‹** in
  the panel's header); on a wide screen the panel sits beside the page and your choice is
  remembered, on a narrow one it opens over the page.
- **Account list**: the browser keeps the last list read, so the page shows it at once.
  It is read again (one AWS call per account) when it is more than an hour old, when the
  session needs a sign-in, or with the list's **Refresh** button; the list's header says
  how old it is.
- **All sessions**: with two SSO sessions or more, the session menu offers **All
  sessions**, one list of the accounts of every session (off until you pick it; picking a
  session ends it). Each account names its session, the filter matches session names, and
  the side panel's tree starts with one node per session. A session that needs a sign-in
  gets its own notice with **Sign in**. The top bar's status and user name, and Settings →
  Organization, stay on the last session picked.
- **Tags**: your own labels on an account (pencil icon → Tags; Enter adds one). They show
  under the account's name, the filter matches them, and the side panel lists them with
  their counts: a click filters on one, a second click (or the ✕ next to the filter)
  ends it.
- **Keyboard**: **Ctrl-K** (⌘K on a Mac), **/** outside a text field, or the magnifier in
  the top bar opens "Open an account". With no text it lists the recently opened (with
  their role) and the favorites; type part of a name, an account ID, an OU path or a tag
  (every word must match). ↑ ↓ move, Enter opens the console with the role shown, → lists
  the account's roles (Enter on an account without a role to use does too), ← goes back,
  Esc closes. It covers the same accounts as the list, so every session in **All
  sessions**.
- **Open the console**: click an account's name. It opens the permission set used last,
  else the default permission set (Settings), else the only one. Otherwise the roles are
  shown; click one. The arrow before an account always shows its roles, each with an
  **Access keys** link for temporary access keys.
- **Links**: console pages saved on an account (pencil icon → Links): a label, then a
  service (`s3`), a console path (`cloudwatch/home#dashboards`) or a console URL copied
  from the address bar, which is turned into its path and region. A link can have its own
  region and role; otherwise it uses the account's default region and one-click role.
  Links show under the account's name and on its favorite card; when no role applies, a
  click lists the account's roles to open the page with.
- **CLI profiles**: **CLI profile** next to a role's **Access keys**, or **CLI profiles**
  on the Favorites panel (each favorite with its one-click role), shows `[profile …]`
  sections to paste into `~/.aws/config`: they sign in through the session's
  `sso-session` section (or its start URL for a legacy profile's sign-in), with the
  account's default region. The app reads the profiles already in your config (their
  names, accounts and roles, nothing else) to name an existing one instead of repeating
  it, and to never reuse a name (a repeated profile stops every `aws` command). It never
  writes the config.
- **Messages** appear at the top of the page: confirmations close after five seconds,
  errors stay until you dismiss them. **Copy** buttons say "Copied" right next to them.
- **Region and service**: the account's own defaults (pencil icon) win over the global
  ones (Settings). A service can be picked from the list or typed as a console path,
  for example `cloudwatch/home#dashboards`.
- **OU paths**: Settings → Organization → **Detect** finds the management account, and
  the Identity Center delegated administrator if there is one. Choose which of the two
  reads the organization, and with which permission set. The OU tree then fills in.
  Detect, then reading the OU paths, walks the organization one OU at a time, as
  Organizations allows: the progress (OUs read and still to read, accounts placed)
  shows in Settings and under the side panel's header.
  An account's OU path can also be typed by hand (pencil icon); it replaces the one
  read from AWS.

## Where data lives

- **Browser `localStorage`**, under the key `aws-sessions:settings` for the origin
  `http://127.0.0.1:47820`: favorites, recents, names, colors, icons, defaults, the chosen
  session, the OU reader choice, the OU paths and the account lists read. Storage is per origin, so a
  different port or host (including `localhost`, which is redirected, and the dev
  server on 47821) starts empty. Use **Settings → Backup → Export / Import** to move
  settings. Nothing about your settings is stored on the server. If the stored settings
  cannot be read (corrupt, or written by a newer version), the app starts from defaults,
  keeps the unreadable text under its own `aws-sessions:settings:corrupt:<time>` key and
  says so, with a button to download it.
- **`~/.config/aws-sessions/secret`** (or `$XDG_CONFIG_HOME/aws-sessions/secret`):
  a random secret, created on first start, directory mode `0700`, file mode `0600`.
  The unlock link carries it, and the browser keeps it in the app's `localStorage`
  (`aws-sessions:access-key`), which no other port can read. It is not part of exported
  settings. Delete the file to lock out every browser; the next start creates a new one
  and prints a new link.
- **`~/.aws/sso/cache`**: the CLI's SSO token cache. The app reads it and, like the
  CLI, refreshes a token about to expire when the cache holds a refresh token, writing
  the refreshed token back (mode `0600`). It never writes `~/.aws/config` or
  `~/.aws/credentials`. From `~/.aws/config` it reads the SSO sessions, and for **CLI
  profiles** the names of the profiles with the account and role of SSO ones.

## Security model

The server can mint credentials for every account you can reach, so it only answers
the browser you unlocked:

- It listens on `127.0.0.1` only.
- It rejects any `Host` other than `127.0.0.1:<port>` (`localhost:<port>` is redirected),
  which blocks DNS-rebinding pages.
- `/api` requests with a foreign `Origin`, or a `Sec-Fetch-Site` other than
  `same-origin` / `none`, are rejected. `POST` bodies must be `application/json`, and the
  server never answers CORS preflights, so other sites cannot post to it.
- Every `/api` route except `/api/unlock` needs the secret in the `X-AWS-Sessions-Key`
  header, compared in constant time. The checks are bound to the API routes, so a
  differently spelled path (`/%61pi/…`) gets them too, and absolute-form request targets
  are refused. Other local programs, containers or VMs that can reach the port, but
  cannot read your secret file, get `401`.
- The secret is not a cookie: browsers send `127.0.0.1` cookies to every port, so any
  other local web server you opened (a container's, say) would receive it. Kept in the
  app's own `localStorage`, it is out of reach of other ports. A custom header also
  forces a CORS preflight on cross-origin requests, which the server never answers.
- Responses from `/api` are `Cache-Control: no-store`. Credentials, sign-in tokens and
  sign-in URLs are never logged.

Anything that can read your home directory can already read the SSO token cache, so
the secret file adds no new exposure.

## Console account switching

The console is opened through the AWS federation endpoint with the role's temporary
credentials. AWS refuses that sign-in while the browser holds a console session for
another account ("You must first log out before logging into a different AWS account").
So, with **Sign out of the current console session before opening another account**
(Settings → Defaults, off by default), the new tab first visits the console sign-out page,
then about 1.5 s later the sign-in URL, and a click always lands in the chosen account.
This signs out console tabs that are already open. Turn it on if a console tab shows that
message; leave it off if you use the console's multi-session mode, or only ever work in one
account at a time. Settings saved in your browser keep the value they had.

## Credits

- The favicon (`public/favicon.svg`) is original artwork for this app: a user with a
  "+", on the red AWS uses for its security services. It is not AWS's IAM Identity
  Center icon.

- [Inter](https://rsms.me/inter/), under the SIL Open Font License 1.1, bundled through
  [Fontsource](https://fontsource.org/): the app loads no font from the network. It
  stands in for the console's own font (Amazon Ember), which the app names first and
  uses only if it is installed on your machine.
- Colors, sizes and spacing from the AWS console's current look, Cloudscape's
  "one-theme" (the open-source [Cloudscape design system](https://cloudscape.design/),
  Apache-2.0).
- Icons: artwork of the [Cloudscape](https://cloudscape.design/) icons, Copyright
  Amazon.com, Inc. or its affiliates, under the Apache License 2.0, copied into
  `src/plugins/aws-icons.generated.ts`; the License and the package's NOTICE are in
  `licenses/cloudscape-components/`. To refresh them, install
  `@cloudscape-design/components` outside this repository, then run
  `node scripts/vendor-cloudscape-icons.ts <path to that package>`; the icons it copies
  are listed in `src/plugins/aws-icon-names.ts`. Icons chosen for accounts come from
  [Material Design Icons](https://pictogrammers.com/library/mdi/).
