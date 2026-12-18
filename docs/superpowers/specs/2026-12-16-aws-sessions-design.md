# AWS Sessions — design

Date: 2026-12-16
Status: approved 2026-12-16

## Intent

A web app that runs only on the user's machine and replaces the IAM Identity
Center access portal for day-to-day use. It reuses the user's existing **AWS CLI
SSO login** (the token in `~/.aws/sso/cache`) to list accounts and permission
sets, and opens the AWS console in one click. On top of what the portal offers,
it adds personal organisation: favorites, recents, a remembered role per account,
OU paths, sorting by usage, and per-account look and defaults.

**Why:** not stated directly by the user. Inferred from the feature list and the
user's `~/.aws/config` (57 profiles across several SSO logins): the stock portal
is slow to navigate across many accounts, gives no organisational context, and
cannot be personalised.

## Goals

1. Choose one SSO login ("session") at a time from those in `~/.aws/config`; the
   choice is remembered.
2. List the accounts and permission sets (roles) of the selected session, like the
   access portal.
3. One-click console access, landing on the right region and service.
4. Favorites.
5. Recent sessions (account + role opens).
6. Remember the last role used on each account.
7. OU path for each account, filterable.
8. Sort by name or by usage.
9. A global default permission-set name for one-click access.
10. Per-account custom name, color and icon.
11. Per-account default region and service, falling back to global defaults.
12. CLI credentials ("keys") per role, like the portal's "Access keys".
13. Sign in from the app when the SSO token is missing or expired.

## Non-goals

- No server-side storage of app configuration. **All configuration lives in the
  browser.**
- No merging of accounts across sessions: one session is shown at a time.
- No changes to `~/.aws/config` (the app does not create or edit profiles).
- Not multi-user, not hosted. The only authentication is the local secret
  described under Security.
- No dependency on an access-portal browser cookie.
- No bulk OU-path editing: the user has Organizations read access in every
  organization, so manual overrides are the exception.

## Anti-goals (failure even if it "works")

- Any other website open in the browser, or any other program that can reach
  `127.0.0.1` without being able to read the user's home directory (Docker
  containers via `host.docker.internal`, Colima/Lima VMs, other macOS users),
  being able to obtain credentials or sign-in URLs from the local server.
- Requiring the user to be signed in to the access portal in the browser.
- Losing all configuration silently (e.g. because the app's origin changed).

## Constraints

- **Initial state:** the only thing available is a valid AWS CLI SSO token in
  `~/.aws/sso/cache`. There is **no** IAM Identity Center portal cookie or browser
  session. Everything must work from the CLI token alone.
- Localhost only. The server binds to `127.0.0.1`.
- Browser storage is per origin (scheme + host + port). The app must therefore be
  served from **one fixed canonical origin**, `http://127.0.0.1:<fixed port>`.
- Stack (latest at time of writing): Vue 3.5, Vuetify 4.x, Vite 8, Pinia, TypeScript,
  Node (v25 installed), Fastify 5, AWS SDK for JavaScript v3.
- The user's config mixes `[sso-session …]` blocks and older profiles that carry
  `sso_start_url` directly (legacy format), across more than one start URL.
- AWS CLI v2 is installed and used for interactive sign-in.

## Approaches considered

### Console access

- **A. Federation endpoint (chosen).** The server exchanges the SSO token for role
  credentials (`sso:GetRoleCredentials`), then calls
  `https://signin.aws.amazon.com/federation?Action=getSigninToken` and builds an
  `Action=login` URL with the destination console URL. Works from the CLI token
  alone; the same credentials serve the "keys" button and OU lookups.
- **B. Portal shortcut links** (`<start-url>/#/console?account_id=…&role_name=…&destination=…`).
  Rejected: requires an access-portal browser session, which the initial state does
  not have.

### How it runs

- **A. One small Node server (chosen).** Fastify serves the built Vue app and a
  small `/api` on the fixed port; `npm start`. In development, Vite's dev server
  proxies `/api` to it.
- **B. API inside Vite's dev server.** Rejected: always runs in dev mode (slower
  start, tooling noise) and ties the API to Vite.

## Architecture

```
Browser (Vue + Vuetify + Pinia)          Local server (Fastify, 127.0.0.1:<port>)        AWS
  all config in localStorage   ── /api ──▶  reads ~/.aws/config + ~/.aws/sso/cache ──▶  SSO portal API
                                            refreshes SSO token (like the CLI)        SSO-OIDC (refresh)
                                            spawns `aws sso login`                    federation endpoint
                                            holds nothing between requests            Organizations
```

The server is stateless with respect to app configuration. It writes only two
files: the AWS CLI's own token cache file, when it refreshes a token exactly as the
CLI would, and its access secret (see Security), created once.

**Partition:** derived from each session's SSO region (`aws`, `aws-cn`,
`aws-us-gov`); federation, console and Organizations endpoints follow the
partition. The standard `aws` partition is the one to test; others are best effort.

### Sessions (server)

- Parse `~/.aws/config` (respect `AWS_CONFIG_FILE`).
- A **session** is one unique SSO start URL (normalised: trailing `/`, `#/` and
  whitespace removed). Sources:
  - each `[sso-session NAME]` block;
  - each profile with `sso_start_url` set directly (legacy).
  Entries with the same start URL are merged into one session.
- **Session id** = the normalised start URL (stable even if the `sso-session` block
  is renamed). **Display name** = the `sso-session` name if one exists, else the
  start URL's subdomain (e.g. `mycompany` from `https://mycompany.awsapps.com/start`).
- **Token lookup** (same as the CLI): `~/.aws/sso/cache/<sha1(sso-session name)>.json`
  for `sso-session` blocks; `~/.aws/sso/cache/<sha1(start URL)>.json` for legacy
  profiles. If both exist for one session, use the valid one with the latest expiry.
- **Token refresh:** for `sso-session` tokens that are expired or within 5 minutes
  of expiry and have a refresh token plus client registration, refresh through
  SSO-OIDC `CreateToken` (grant type `refresh_token`) and write the cache file back
  in the CLI's format. Legacy tokens cannot be refreshed. `@aws-sdk/token-providers`
  may be used if it fits; otherwise implement directly.
- **Sign in:** `aws sso login --sso-session NAME` if an `sso-session` exists for the
  start URL, else `aws sso login --profile <first legacy profile with that URL>`.
  Spawned with `execFile` (argument array, no shell); NAME must match a name found
  in the config. The CLI opens the system browser for approval; the UI polls the
  session list until the token is valid. If `aws` is not on `PATH`, the UI shows the
  command to copy instead.

### Server API

All responses carry `Cache-Control: no-store`. Credentials and sign-in URLs are
never logged and never kept after the response.

| Method & path | Purpose |
|---|---|
| `GET /api/sessions` | Sessions with `{id, name, startUrl, ssoRegion, token: {status: valid\|expired\|missing, expiresAt}, canSignIn}` |
| `POST /api/sessions/:id/login` | Spawn `aws sso login`; returns immediately |
| `GET /api/sessions/:id/accounts` | All accounts with their roles: `[{accountId, accountName, emailAddress, roles: [roleName]}]`. `ListAccounts` (paginated) then `ListAccountRoles` per account with a concurrency limit (about 8) and retry on throttling |
| `POST /api/sessions/:id/console` | Body `{accountId, roleName, region?, service?}` → `{url}` (federation login URL) |
| `POST /api/sessions/:id/credentials` | Body `{accountId, roleName}` → `{accessKeyId, secretAccessKey, sessionToken, expiration}` |
| `POST /api/sessions/:id/org-discovery` | Body `{candidates: [{accountId, roleName}]}` → `{managementAccountId?, delegatedIdentityCenterAccountId?}` (see OU paths) |
| `POST /api/sessions/:id/org-paths` | Body `{accountId, roleName}` of the OU reader → `{[accountId]: "Root/Prod/Data"}` |

Errors use a JSON body `{code, message}`; `code: "TOKEN_EXPIRED"` / `"TOKEN_MISSING"`
lets the UI show the Sign in action.

### Console sign-in

1. `GetRoleCredentials(accountId, roleName, accessToken)` against the session's SSO region.
2. `GET https://signin.aws.amazon.com/federation?Action=getSigninToken&Session=<json>`
   (no `SessionDuration`; the console session follows the credential lifetime).
3. Return `https://signin.aws.amazon.com/federation?Action=login&Issuer=<app>&Destination=<console url>&SigninToken=<token>`.

**Destination URL:** `https://{region}.console.aws.amazon.com/{servicePath}/home?region={region}`.
No service → console home for the region. No region → `https://console.aws.amazon.com/`.
Services come from a built-in catalog (id, label, path, optional URL template for
global services such as IAM, S3, Billing) plus free text for any console path.

**Opening the tab:** the browser blocks `window.open` after an `await`. The UI opens
a blank tab synchronously on click, then sets its location when the URL arrives
(and closes it with an error toast on failure).

**Builder must verify — switching accounts:** when the browser already holds a
console session for another account, AWS may refuse the federated login ("you must
first log out"). Verify the real behaviour early. Default handling if it refuses:
route the login URL through the console logout endpoint
(`https://signin.aws.amazon.com/oauth?Action=logout&redirect_uri=<login url>`) or an
equivalent, so a click always lands in the chosen account. Also check how the
console's opt-in multi-session mode treats federated sign-ins; if it adds a session
instead of replacing one, prefer that path when the user has enabled it. Report what
was found.

**Found (verified against AWS, 2026-12-16):**
- With a console session open for another account, the federated login answers
  HTTP 400 "You must first log out before logging into a different AWS account".
- The logout endpoint ignores a `redirect_uri` pointing at the federation endpoint: it
  redirects to `https://aws.amazon.com/console/`, so the wrapped URL never signs in.
- What works: the opened tab goes to `https://signin.aws.amazon.com/oauth?Action=logout`
  (no `redirect_uri`), and the app then sends the same tab to the login URL. AWS
  answered the sign-out in about 0.3 s, and the app waits 1.5 s. The tab keeps its
  `opener` on this path, because a browser only lets the page that opened a
  cross-origin tab navigate it. On the direct path the opener is still cleared.
- So "sign out first" is on by default. The multi-session mode was not tested, because
  turning it on changes the user's console settings. Users who enable it can turn
  "sign out first" off.

### OU paths

The user has Organizations-level access in every organisation. Per session, the
**OU reader** is one of two accounts, picked in settings, plus a role on it:

- **Management account.** Detected with `organizations:DescribeOrganization`
  (`MasterAccountId`), which any member account can call. Discovery tries the
  candidates the UI sends, in order: the most recently used account + role, then
  the global default role on other accounts; at most 5 attempts.
- **Identity Center delegated administrator account.** Detected from the
  management account's delegation configuration:
  `organizations:ListDelegatedAdministrators` with service principal
  `sso.amazonaws.com`, called with the management account role. If no account is
  delegated, this choice **defaults to the management account**.

Rules:

- The default pick is the **management account**.
- Discovery runs automatically the first time a session's accounts are listed and
  no reader is set, and again on demand ("Detect" in settings). Results are cached
  in the browser.
- If detection fails, the user can choose either account manually from the
  session's account list.
- The role defaults to the global default role name if the account has it,
  otherwise the account's first role; the user can change it.
- After any change of reader, OU paths are fetched again.

`org-paths` gets the reader role's credentials, then walks the tree from the root
  (`ListRoots`, `ListOrganizationalUnitsForParent`, `ListAccountsForParent`,
  `DescribeOrganizationalUnit` names as needed), low concurrency, retry on
  throttling. Organizations calls go to the partition's Organizations region
  (`us-east-1` for `aws`).
- Paths are cached in the browser with a fetch time and refreshed on demand
  (button in settings and next to the OU tree).
- A **manual OU path override** per account always wins over the fetched path.
- Without a reader and without an override, the account has no OU path and is
  grouped under "No OU" in the tree.

### Client data (browser)

Stored in `localStorage` under one key, as one versioned JSON document. Pinia store,
persisted on change. Shape (indicative):

```ts
interface Settings {
  version: 1
  selectedSessionId?: string
  global: {
    defaultRoleName?: string        // one-click default permission set name
    defaultRegion?: string
    defaultService?: string         // catalog id or free console path
  }
  sessions: Record<SessionId, {
    org?: {
      managementAccountId?: string
      delegatedIdentityCenterAccountId?: string   // equals managementAccountId when none delegated
      detectedAt?: string
    }
    orgReader?: {
      source: 'management' | 'delegatedIdentityCenter'
      accountId: string
      roleName: string
    }
    orgPaths?: { fetchedAt: string; byAccount: Record<AccountId, string> }
    accountsCache?: { fetchedAt: string; accounts: Account[] }
    accounts: Record<AccountId, {
      alias?: string
      color?: string
      icon?: string                 // mdi icon name
      defaultRegion?: string
      defaultService?: string
      ouPathOverride?: string
      favorite?: boolean
      lastRole?: string
      openCount?: number
      lastOpenedAt?: string
    }>
    recents: { accountId: string; roleName: string; at: string }[]   // newest first, max 20
  }>
}
```

- The account list shows the cached list immediately, then refreshes in the
  background; a manual refresh button forces it.
- **Export / import** of the whole document as a JSON file. Import validates the
  version, asks for confirmation, and replaces the current settings.
- Schema changes go through a migration from `version` N to N+1.

### Behaviour

- **One-click on an account:** role = that account's `lastRole` if still granted;
  else the global default role name if the account has it; else expand the role
  list. Region/service = account defaults, else global defaults.
- **Opening any console** (account click, role button, recent, favorite) updates
  `lastRole`, increments `openCount`, sets `lastOpenedAt`, and pushes to `recents`
  (removing an older identical account+role entry).
- **Sort:** by name (alias if set, else AWS name, case-insensitive) or by usage
  (`openCount` desc, then name).
- **Filter:** the OU tree selection (a node selects its whole subtree) combined with
  the search box, which matches alias, AWS name, account ID and OU path.
- **Keys:** dialog with copy buttons for (a) `export AWS_ACCESS_KEY_ID=…` lines and
  (b) a `~/.aws/credentials` profile block, plus the expiration time.

### UI

```
┌──────────────────────────────────────────────────────────────────────┐
│ AWS Sessions  [acme ▾  ● valid 5h12]         [ search name/id/OU ]  ⚙ │
├──────────────┬───────────────────────────────────────────────────────┤
│ OU tree      │ ★ Favorites                                           │
│ ▾ Root       │   [■ COMOS PRD]  [■ Pilot]  [■ MC2]                    │
│   ▸ Prod (12)│ ⟲ Recent                                              │
│   ▸ Dev  (30)│   COMOS PRD · AdministratorAccess · 10 min ago   ▶    │
│   ▸ Sbx  (15)│ All accounts (57)            Sort: (Name) (Usage)     │
│              │ ■ COMOS PRD   1234…9012   Root/Prod/Data     ☆ ✎      │
│              │     ▶ AdministratorAccess (last)  ▶ ReadOnly   🔑     │
└──────────────┴───────────────────────────────────────────────────────┘
```

- **App bar:** session picker with token status chip (valid + time left / expired /
  missing) and a Sign in button when not valid; search; settings.
- **Left drawer:** OU tree built from the effective paths, with account counts.
- **Main:** Favorites (cards in the account's color and icon), Recent (list), All
  accounts (rows, expandable roles, "last" badge on the remembered role, star, edit,
  keys per role).
- **Edit dialog (✎):** alias (AWS name shown underneath), color, icon (searchable
  Material Design Icons picker), default region, default service, OU path override.
- **Settings:** global default role name, region, service; per session the OU
  reader (choice between management account and Identity Center delegated admin
  account, each showing the detected account ID and name, a role selector, and
  "Detect" / "Refresh OU paths" buttons); export/import.
- Light/dark follows the system.
- Empty states: no SSO sessions in config (with a pointer to `aws configure sso`);
  token missing/expired (Sign in); no accounts.

### Security

- **Access secret (persistent).** On first start the server creates a random
  secret (32 bytes, base64url) in `$XDG_CONFIG_HOME/aws-sessions/secret`, default
  `~/.config/aws-sessions/secret`, directory `0700`, file `0600`. It is reused on
  every later start, so bookmarks keep working across restarts. Anything able to
  read that file can already read the SSO token cache, so it adds no new exposure.
- **Unlocking the browser.** `npm start` prints and opens (macOS `open`)
  `http://127.0.0.1:<port>/unlock#<secret>`. The page reads the fragment (never
  sent in a request line), replaces its own URL with `/`, POSTs the secret to
  `/api/unlock` to check it, and on success keeps it in the origin's `localStorage`
  (`aws-sessions:access-key`, outside the exported settings).
- **Every `/api` route except `/api/unlock`** requires the secret in the
  `X-AWS-Sessions-Key` header (constant-time comparison); otherwise
  `401 {code: "LOCKED"}`, and the UI shows a "Locked — open the link printed by
  `npm start`" screen. Static files are served without it (they hold no secrets).
  *Changed after the final review (2026-12-16):* the first design used an
  `HttpOnly; SameSite=Strict` cookie, but cookies are shared by every port of
  `127.0.0.1` and `SameSite` treats other ports as the same site, so any other local
  web server the browser visited (a container's, for instance) would receive the
  secret. `localStorage` is isolated per origin, port included.
- **The API checks are bound to the API routes**, not to the raw URL: the router
  percent-decodes paths, so `/%61pi/credentials` reaches `/api/credentials`.
  Absolute-form request targets (`GET http://host/path`) are refused.
- Listen on `127.0.0.1` only.
- **Host check:** requests with `Host` other than `127.0.0.1:<port>` are rejected
  (403), except `localhost:<port>`, which is redirected to the canonical origin.
  This blocks DNS-rebinding attacks.
- **Origin check on `/api`:** reject any request carrying an `Origin` other than the
  canonical origin, and any request with `Sec-Fetch-Site` other than `same-origin`
  or `none`. `POST` bodies must be `application/json`, so cross-site posts need a
  preflight, which the server never answers.
- No CORS headers.
- The dev setup (Vite proxy) must keep these checks meaningful; dev mode may relax
  only the canonical origin to the Vite dev origin.

### Errors

- `~/.aws/config` absent or no SSO entries → empty state.
- Token missing/expired → `TOKEN_*` code → Sign in.
- `GetRoleCredentials` denied (role removed) → toast; the next refresh drops it.
- OU reader lacks permission, or discovery fails → error shown in settings; the
  user can pick the account manually; manual overrides still work.
- Missing/invalid access key → `LOCKED` → locked screen.
- AWS throttling → retry with backoff in the server.
- Network/AWS errors surface as a toast with the AWS error message.

### Testing

- **Unit (Vitest):** config parsing into sessions (sso-session, legacy, merging by
  start URL); token cache file selection and validity; role resolution order;
  destination URL building; OU tree building and filtering; sorting; recents update;
  storage migration and import validation; Host/Origin guard; secret creation
  (permissions, reuse) and access-key check; OU reader default and fallback rules.
- **Server routes:** with the AWS SDK clients mocked.
- **Manual end-to-end** with a real login, starting from the initial state (valid CLI
  token, no portal cookie, fresh browser profile): list accounts, open console on a
  chosen region/service, switch to a second account, copy keys, detect the
  management and delegated accounts, fetch OU paths; restart the server and check
  a bookmark still works; check an API call without the access key is refused.

## Left to the builder

- The fixed port (pick an uncommon one; overridable by env var with a warning that
  changing it loses browser-stored settings).
- Project layout, scripts (`dev`, `build`, `start`, `test`), and whether the server
  TypeScript runs via Node's built-in type stripping or a build step.
- Service catalog contents and region list.
- Color palette and icon picker implementation (load the MDI name list lazily).
- Concurrency limits, retry/backoff parameters, cache refresh timing.
- Exact component breakdown.
