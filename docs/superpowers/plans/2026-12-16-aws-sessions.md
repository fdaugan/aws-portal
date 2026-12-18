# AWS Sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A localhost-only Vue/Vuetify web app that uses the AWS CLI SSO token to list accounts and roles and to open the AWS console in one click. It adds favorites, recents, a remembered role per account, OU paths, usage sorting and per-account personalisation, with all settings kept in the browser.

**Architecture:** A small Fastify server (TypeScript run directly by Node) binds `127.0.0.1:47820`. It reads `~/.aws/config` and the SSO token cache, talks to AWS (SSO portal, SSO-OIDC refresh, federation endpoint, Organizations) behind an `AwsGateway` interface, and serves the built Vue app. Requests are guarded by a Host/Origin check and a secret cookie. The Vue 3 + Vuetify 4 + Pinia client keeps every setting in `localStorage` and holds the domain logic (role resolution, sorting, OU tree) in pure, unit-tested modules.

**Tech Stack:** Node ≥ 24, TypeScript, Fastify 5, @fastify/static, AWS SDK v3 (`client-sso`, `client-sso-oidc`, `client-organizations`), Vue 3.5, Vuetify 4, Pinia, Vite 8, Vitest 5 + happy-dom, @mdi/font, concurrently.

**Spec:** `docs/superpowers/specs/2026-12-16-aws-sessions-design.md`

## Global Constraints

- Work on branch `feat/aws-sessions-app` (created in Task 1 from `main`).
- Node ≥ 24. Server code runs with `node server/index.ts` (built-in type stripping), so all server and `shared/` code uses **erasable TypeScript only**: no `enum`, no `namespace`, no constructor parameter properties. Relative imports end in `.ts` everywhere.
- Latest versions at install time. TypeScript: latest (7.x) if `vue-tsc` type-checks with it; otherwise pin `typescript@~6.0.3`.
- Server listens on `127.0.0.1` only. Canonical origin `http://127.0.0.1:47820`. Dev (Vite) origin `http://127.0.0.1:47821`. Port override: env `AWS_SESSIONS_PORT`, which prints a warning that browser-stored settings are tied to the port.
- All app configuration is stored in browser `localStorage` under key `aws-sessions:settings`. The server writes only two files: the AWS CLI SSO token cache file, when it refreshes a token, and the secret file at `$XDG_CONFIG_HOME/aws-sessions/secret` (default `~/.config/aws-sessions/secret`; dir `0700`, file `0600`).
- Never log credentials, sign-in tokens, sign-in URLs or the secret. The one exception is printing the unlock link at startup. All `/api` responses carry `Cache-Control: no-store`. Fastify `logger: false`.
- AWS SDK clients are created with `{ maxAttempts: 8, retryMode: 'adaptive' }`. This is the throttling retry; there is no custom backoff.
- Child processes use `spawn`/`execFile` with argument arrays, never a shell.
- Cookie: `aws_sessions=<secret>; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000`.
- UI copy in English. Light/dark follows the system.

## Review Focus

1. **Token cache files written by other CLI/SDK versions.** `expiresAt` may end in `UTC` instead of `Z`, may carry milliseconds or `+00:00`, and the cache folder may hold unreadable JSON. The app should parse these, or skip a bad file, and never crash. Test owned by Task 3.
2. **Legacy profiles whose configured start URL has a trailing `/` or `#/`.** The token must still be found, because the CLI's cache key is the SHA-1 of the *raw* configured URL, not the normalised session id. Test owned by Task 3.
3. **SSO token revoked server-side but not yet expired locally.** AWS answers `UnauthorizedException`, and the user should see "Sign in", not a generic AWS error. Test owned by Task 7.
4. **Browser storage that is corrupt, or written by a newer version.** The app should start with defaults and keep the raw text under a backup key, instead of a blank screen or silently losing it. Test owned by Task 9.
5. **A remembered role, favorite or recent that is no longer granted.** One-click should fall back to the default role, and stale favorites/recents should be hidden instead of broken. Tests owned by Tasks 10 and 11.

## Plan decisions beyond the spec (flag in review)

- The spec's API paths are indicative. This plan carries `sessionId` in the body or query, because session ids are URLs: `GET /api/sessions`, `POST /api/login`, `GET /api/accounts?sessionId=`, `POST /api/console`, `POST /api/credentials`, `POST /api/org/discover`, `POST /api/org/paths`, `POST /api/unlock`.
- One-click with **exactly one role** granted uses that role. The spec says "else expand the role list"; expanding a single role is pointless.
- New global setting `logoutFirst` (sign out of the current console session before federating). Its default comes from the switch-accounts check in Task 8. The app can't detect whether the user enabled console multi-session, so the user decides.
- Global `sortMode` is persisted, so the chosen sort survives reloads.
- `--fake` server flag with a fake `AwsGateway`, used for UI work and browser checks without touching AWS. Not exposed in the UI.
- Account icon rendering uses `@mdi/font` (any icon name works). The picker extracts names from the font's CSS, loaded lazily.

---

### Task 1: Scaffold and shared pure modules

**Files:**
- Create: `package.json`, `.gitignore`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.server.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/App.vue`, `src/plugins/vuetify.ts`, `server/config.ts`
- Create: `shared/api-types.ts`, `shared/partition.ts`, `shared/regions.ts`, `shared/services.ts`, `shared/destination.ts`
- Test: `shared/partition.test.ts`, `shared/destination.test.ts`
- Commit also: `docs/superpowers/specs/2026-12-16-aws-sessions-design.md`, `docs/superpowers/plans/2026-12-16-aws-sessions.md`

**Interfaces:**
- Produces (`server/config.ts`): `DEFAULT_PORT = 47820`, `DEV_PORT = 47821`, `HOST = '127.0.0.1'`
- Produces (`shared/api-types.ts`), copy exactly:

```ts
export type SessionId = string // normalised SSO start URL
export type TokenStatus = 'valid' | 'expired' | 'missing'
export interface SessionInfo {
  id: SessionId; name: string; startUrl: string; ssoRegion: string
  token: { status: TokenStatus; expiresAt?: string }
  canSignIn: boolean; loginCommand: string
}
export interface AccountWithRoles { accountId: string; accountName: string; emailAddress?: string; roles: string[] }
export interface RoleRef { accountId: string; roleName: string }
export interface RoleRequest extends RoleRef { sessionId: SessionId }
export interface ConsoleRequest extends RoleRequest { region?: string; service?: string; logoutFirst?: boolean }
export interface ConsoleResponse { url: string }
export interface RoleCredentials { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string }
export interface OrgDiscoverRequest { sessionId: SessionId; candidates: RoleRef[]; preferredRoleName?: string }
export interface OrgDiscoverResult { managementAccountId: string; delegatedIdentityCenterAccountId: string; delegatedDetected: boolean }
export type OrgPathsRequest = RoleRequest
export type OrgPaths = Record<string, string> // accountId -> "Root/Prod/Data"
export type ErrorCode =
  | 'LOCKED' | 'FORBIDDEN_HOST' | 'FORBIDDEN_ORIGIN' | 'UNSUPPORTED_MEDIA_TYPE' | 'BAD_REQUEST'
  | 'UNKNOWN_SESSION' | 'TOKEN_MISSING' | 'TOKEN_EXPIRED' | 'LOGIN_UNAVAILABLE'
  | 'ORG_DISCOVERY_FAILED' | 'AWS_ERROR' | 'INTERNAL'
export interface ApiErrorBody { code: ErrorCode; message: string }
```

- Produces (`shared/partition.ts`): `type Partition = 'aws' | 'aws-cn' | 'aws-us-gov'`; `partitionForRegion(region: string): Partition` (`cn-*` → `aws-cn`, `us-gov-*` → `aws-us-gov`, else `aws`); `endpointsFor(p: Partition): PartitionEndpoints` with `{ federation, logout, consoleHost, regionalConsoleHost(region): string, orgRegion }`:

| Partition | federation | logout | consoleHost | regional | orgRegion |
|---|---|---|---|---|---|
| aws | `https://signin.aws.amazon.com/federation` | `https://signin.aws.amazon.com/oauth?Action=logout` | `console.aws.amazon.com` | `{region}.console.aws.amazon.com` | `us-east-1` |
| aws-cn | `https://signin.amazonaws.cn/federation` | `https://signin.amazonaws.cn/oauth?Action=logout` | `console.amazonaws.cn` | `{region}.console.amazonaws.cn` | `cn-northwest-1` |
| aws-us-gov | `https://signin.amazonaws-us-gov.com/federation` | `https://signin.amazonaws-us-gov.com/oauth?Action=logout` | `console.amazonaws-us-gov.com` | `{region}.console.amazonaws-us-gov.com` | `us-gov-west-1` |

- Produces (`shared/services.ts`): `interface ServiceEntry { id: string; label: string; path: string; global?: boolean }`, `SERVICES: ServiceEntry[]`, `findService(id: string): ServiceEntry | undefined`. It must include at least `ec2` (`ec2/home`), `s3` (`s3/home`), `lambda` (`lambda/home`), `cloudwatch` (`cloudwatch/home`), `iam` (`iam/home`, global), `billing` (`billing/home`, global), `organizations` (`organizations/v2/home`, global), `route53` (`route53/v2/home`, global), `cloudfront` (`cloudfront/v4/home`, global). Add about 20 more common services at the builder's choice.
- Produces (`shared/regions.ts`): `REGIONS: { id: string; label: string }[]` (commercial regions).
- Produces (`shared/destination.ts`): `buildDestination(partition: Partition, region?: string, service?: string): string`

- [ ] **Step 1: Create the branch**

Run: `git checkout -b feat/aws-sessions-app`

- [ ] **Step 2: Initialise the package and install dependencies**

`package.json`: `"name": "aws-sessions"`, `"private": true`, `"type": "module"`, `"engines": { "node": ">=24" }`.
Run: `npm i vue vuetify pinia @mdi/font fastify @fastify/static @aws-sdk/client-sso @aws-sdk/client-sso-oidc @aws-sdk/client-organizations`
Run: `npm i -D vite @vitejs/plugin-vue vite-plugin-vuetify typescript vue-tsc vitest happy-dom @types/node concurrently`
`.gitignore`: `node_modules/`, `dist/`.

- [ ] **Step 3: TypeScript configs and Vite/Vitest config**

- `tsconfig.json`: references only.
- `tsconfig.app.json`: `src/**`, `shared/**`; `moduleResolution: bundler`, `types: ["vite/client"]`.
- `tsconfig.server.json`: `server/**`, `shared/**`; `module: nodenext`, `types: ["node"]`.
- Both configs: `strict`, `noEmit`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `erasableSyntaxOnly`.

`vite.config.ts`:
- `plugins: [vue(), vuetify({ autoImport: true })]`
- `server: { host: HOST, port: DEV_PORT, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:47820', changeOrigin: true } } }`. `changeOrigin` makes the Host header match the canonical host in dev.
- `test.projects`: `server` (environment `node`, include `server/**/*.test.ts`, `shared/**/*.test.ts`) and `web` (environment `happy-dom`, include `src/**/*.test.ts`).

Scripts for now: `"test": "vitest run"`, `"typecheck": "vue-tsc --noEmit -p tsconfig.app.json && tsc --noEmit -p tsconfig.server.json"`, `"build": "vite build"`.

- [ ] **Step 4: Minimal app shell**

- `src/plugins/vuetify.ts`: `createVuetify({ theme: { defaultTheme: 'system' }, icons: { defaultSet: 'mdi' } })`, with `import '@mdi/font/css/materialdesignicons.css'`.
- `src/main.ts` mounts `App.vue` with Pinia and Vuetify.
- `App.vue` renders a `v-app` with an app bar titled "AWS Sessions".

- [ ] **Step 5: Write failing tests `shared/partition.test.ts` and `shared/destination.test.ts`**

```ts
expect(partitionForRegion('eu-west-1')).toBe('aws')
expect(partitionForRegion('cn-north-1')).toBe('aws-cn')
expect(partitionForRegion('us-gov-west-1')).toBe('aws-us-gov')
expect(endpointsFor('aws').regionalConsoleHost('eu-west-3')).toBe('eu-west-3.console.aws.amazon.com')

// buildDestination
expect(buildDestination('aws')).toBe('https://console.aws.amazon.com/console/home')
expect(buildDestination('aws', 'eu-west-3')).toBe('https://eu-west-3.console.aws.amazon.com/console/home?region=eu-west-3')
expect(buildDestination('aws', 'eu-west-1', 'ec2')).toBe('https://eu-west-1.console.aws.amazon.com/ec2/home?region=eu-west-1')
expect(buildDestination('aws', 'eu-west-1', 'iam')).toBe('https://console.aws.amazon.com/iam/home')            // global
expect(buildDestination('aws', 'eu-west-1', 'sagemaker')).toBe('https://eu-west-1.console.aws.amazon.com/sagemaker/home?region=eu-west-1') // free id
expect(buildDestination('aws', 'eu-west-1', 'cloudwatch/home#dashboards')).toBe('https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#dashboards')
expect(buildDestination('aws', 'eu-west-1', '/ec2/home?x=1')).toBe('https://eu-west-1.console.aws.amazon.com/ec2/home?x=1&region=eu-west-1')
expect(buildDestination('aws', undefined, 'ec2')).toBe('https://console.aws.amazon.com/ec2/home')
expect(buildDestination('aws-cn', 'cn-north-1', 'ec2')).toBe('https://cn-north-1.console.amazonaws.cn/ec2/home?region=cn-north-1')
```

- [ ] **Step 6: Run, expect FAIL** — `npx vitest run shared` fails with "Cannot find module" / not defined.

- [ ] **Step 7: Implement `shared/*.ts`**

`buildDestination` rules:
- Path: catalog `path` if `findService(service)` matches. Otherwise the free text with the leading `/` stripped; if it matches `^[a-z0-9-]+$`, append `/home`.
- No service → `console/home`.
- With a region and a non-global service: the host is the regional host, and `region=<region>` goes into the query. Use `&` if the path already has `?`. Keep any `#fragment` after the query.
- Without a region, or for a global service: host `consoleHost`, no region parameter.

- [ ] **Step 8: Verify**

Run: `npm test` → PASS. `npm run typecheck` → no errors. If `vue-tsc` fails on TypeScript 7, run `npm i -D typescript@~6.0.3` and re-run. Then `npm run build` → `dist/index.html` exists.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "chore: scaffold Vue/Vuetify/Fastify project and shared console destination helpers"
```

---

### Task 2: Parse SSO sessions from `~/.aws/config`

**Files:**
- Create: `server/aws/sso-config.ts`
- Test: `server/aws/sso-config.test.ts`

**Interfaces:**
- Produces:

```ts
export interface IniSection { type: 'profile' | 'sso-session' | 'other'; name: string; values: Record<string, string> }
export function parseIni(text: string): IniSection[]
export interface SsoSessionDef {
  id: SessionId            // normalizeStartUrl(startUrl)
  name: string             // first sso-session name, else first hostname label of the URL
  startUrl: string         // first raw value seen
  ssoRegion: string
  ssoSessionNames: string[] // [sso-session X] blocks with this URL
  legacyStartUrls: string[] // raw sso_start_url values from legacy profiles (deduped, unnormalised)
  legacyProfiles: string[]  // legacy profile names
}
export function normalizeStartUrl(url: string): string
export function parseSsoSessions(text: string): SsoSessionDef[]
export function defaultConfigPath(): string               // AWS_CONFIG_FILE ?? ~/.aws/config
export async function loadSsoSessions(configPath: string): Promise<SsoSessionDef[]> // missing file -> []
```

- [ ] **Step 1: Write failing tests**

- `[sso-session corp]` + `[profile a]` with `sso_session = corp` → 1 session: `name 'corp'`, `ssoSessionNames ['corp']`, `legacyProfiles []`, `id` = normalised URL.
- Two legacy profiles with `sso_start_url = https://x.awsapps.com/start` and `https://x.awsapps.com/start/#/` → 1 session, `id 'https://x.awsapps.com/start'`, `legacyStartUrls` holds **both raw values**, `legacyProfiles` both names, `name 'x'`.
- An `sso-session` and a legacy profile with the same URL → merged, `name` = the sso-session name.
- Two different URLs → two sessions, in order of first appearance.
- Ignored: comment lines (`#`, `;`), indented nested lines (`s3 =` / `  max_concurrent_requests = 10`), `[default]` without SSO keys, a profile with `sso_session` pointing at a missing block.
- `loadSsoSessions('/nonexistent')` resolves `[]`.

- [ ] **Step 2: Run, expect FAIL** — `npx vitest run server/aws/sso-config`

- [ ] **Step 3: Implement `server/aws/sso-config.ts`**

- `[default]` counts as profile `default`.
- Split key/value on the first `=` and trim both.
- `normalizeStartUrl`: trim, strip a trailing `#/` or `#`, strip trailing `/`.

- [ ] **Step 4: Run, expect PASS**

- [ ] **Step 5: Commit** — `git commit -m "feat(server): parse SSO sessions from AWS config"`

---

### Task 3: Token cache, refresh and token provider

**Files:**
- Create: `server/errors.ts`, `server/aws/sender.ts`, `server/aws/token-cache.ts`, `server/aws/token-refresh.ts`, `server/aws/token-provider.ts`
- Test: `server/aws/token-cache.test.ts`, `server/aws/token-provider.test.ts`

**Interfaces:**
- Consumes: `SsoSessionDef` (Task 2), `ErrorCode`, `TokenStatus` (Task 1)
- Produces:

```ts
// server/errors.ts
export const STATUS_BY_CODE: Record<ErrorCode, number> // LOCKED 401, FORBIDDEN_HOST 403, FORBIDDEN_ORIGIN 403,
  // UNSUPPORTED_MEDIA_TYPE 415, BAD_REQUEST 400, UNKNOWN_SESSION 404, TOKEN_MISSING 401, TOKEN_EXPIRED 401,
  // LOGIN_UNAVAILABLE 409, ORG_DISCOVERY_FAILED 422, AWS_ERROR 502, INTERNAL 500
export class AppError extends Error { readonly code: ErrorCode; readonly status: number; constructor(code: ErrorCode, message: string) }
// server/aws/sender.ts
export type Sender = { send(command: any): Promise<any> }
// server/aws/token-cache.ts
export interface CachedToken {
  file: string; kind: 'sso-session' | 'legacy'; accessToken: string; expiresAt: Date
  refreshToken?: string; clientId?: string; clientSecret?: string; registrationExpiresAt?: Date
  raw: Record<string, unknown>
}
export function defaultCacheDir(): string                          // ~/.aws/sso/cache
export function cacheFile(cacheDir: string, key: string): string   // join(cacheDir, sha1hex(key) + '.json')
export function parseAwsTime(value: unknown): Date | undefined
export async function readCandidateTokens(def: SsoSessionDef, cacheDir: string): Promise<CachedToken[]>
export function bestToken(tokens: CachedToken[], now: Date): CachedToken | undefined
export function tokenStatus(t: CachedToken | undefined, now: Date): { status: TokenStatus; expiresAt?: string }
// server/aws/token-refresh.ts
export const REFRESH_WINDOW_MS = 300_000
export function canRefresh(t: CachedToken, now: Date): boolean
export function shouldRefresh(t: CachedToken, now: Date): boolean
export function formatAwsTime(d: Date): string                     // 'YYYY-MM-DDTHH:MM:SSZ'
export async function refreshCachedToken(t: CachedToken, oidc: Sender, now: Date): Promise<CachedToken>
// server/aws/token-provider.ts
export interface TokenProvider {
  getAccessToken(def: SsoSessionDef): Promise<string>               // throws AppError TOKEN_MISSING / TOKEN_EXPIRED
  status(def: SsoSessionDef): Promise<{ status: TokenStatus; expiresAt?: string }>
}
export function createTokenProvider(o: { cacheDir: string; oidcFor(region: string): Sender; now?: () => Date }): TokenProvider
```

- [ ] **Step 1: Write failing tests** (temp dir per test; files named with `cacheFile`)

- `parseAwsTime` gives the same instant for `'2026-12-16T20:00:00Z'`, `'2026-12-16T20:00:00UTC'`, `'2026-12-16T20:00:00.000Z'` and `'2026-12-16T20:00:00+00:00'`. It returns `undefined` for `'soon'` and `42`. *(Review Focus 1)*
- `readCandidateTokens` finds the sso-session token at `cacheFile(dir, 'corp')`. It finds the legacy token at `cacheFile(dir, 'https://x.awsapps.com/start/#/')`, the raw configured value, when the session id is `https://x.awsapps.com/start`. *(Review Focus 2)*
- A cache file containing `{oops` or lacking `accessToken` is skipped, not thrown. *(Review Focus 1)*
- `bestToken`:
  - a valid token with a later expiry beats a valid token with an earlier one;
  - with none valid, a refreshable one beats a non-refreshable one.
- Provider, fake `oidc.send`:
  - Valid token (expires in 1 h) → returns it, and `send` is not called.
  - Expired legacy token → rejects with `code 'TOKEN_EXPIRED'`. No files → `'TOKEN_MISSING'`.
  - sso-session token expiring in 2 min, with `refreshToken` / `clientId` / `clientSecret`:
    - `send` receives a `CreateTokenCommand` with `grantType 'refresh_token'` and returns `{ accessToken: 'new', expiresIn: 3600, refreshToken: 'r2' }`;
    - the result is `'new'`;
    - the file now holds `accessToken 'new'`, `refreshToken 'r2'`, and an `expiresAt` matching `/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/`;
    - the file mode is `0o600`.
  - Two concurrent `getAccessToken` calls on that token → `send` called once.
  - Refresh rejects while the token is still valid for 2 min → returns the old token.

- [ ] **Step 2: Run, expect FAIL**

- [ ] **Step 3: Implement the modules**

- `bestToken`: the valid token with the latest expiry. If none is valid, the refreshable one with the latest expiry. Otherwise the latest overall.
- `canRefresh`: kind `sso-session`, with `refreshToken`, `clientId` and `clientSecret`, and `registrationExpiresAt` absent or in the future.
- `shouldRefresh`: `canRefresh` and `expiresAt - now < REFRESH_WINDOW_MS`.
- Refresh writes `{...raw, accessToken, expiresAt, refreshToken}` back to the same file with `mode: 0o600`.
- The provider memoises in-flight refreshes per `def.id`.
- `status()` runs the same refresh path, then reports `tokenStatus`.

- [ ] **Step 4: Run, expect PASS**

- [ ] **Step 5: Commit** — `git commit -m "feat(server): read and refresh AWS CLI SSO tokens"`

---

### Task 4: Access secret and request guard

**Files:**
- Create: `server/security/secret.ts`, `server/security/guard.ts`
- Test: `server/security/secret.test.ts`, `server/security/guard.test.ts`

**Interfaces:**
- Produces:

```ts
// secret.ts
export function defaultSecretDir(): string                 // join(XDG_CONFIG_HOME ?? ~/.config, 'aws-sessions')
export async function ensureSecret(dir: string): Promise<string>
export function secretsEqual(a: string, b: string): boolean // sha256 both, timingSafeEqual
// guard.ts
export const COOKIE_NAME = 'aws_sessions'
export const COOKIE_MAX_AGE_S = 34_560_000
export interface GuardOptions { port: number; allowedOrigins: string[]; secret: string }
export interface RequestFacts { method: string; url: string; host?: string; origin?: string; secFetchSite?: string; contentType?: string; cookie?: string }
export type GuardDecision =
  | { action: 'allow' }
  | { action: 'redirect'; location: string }
  | { action: 'reject'; status: number; code: ErrorCode }
export function checkRequest(r: RequestFacts, o: GuardOptions): GuardDecision
export function parseCookies(header?: string): Record<string, string>
export function unlockCookie(secret: string): string // `aws_sessions=${secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=34560000`
```

`checkRequest` rules, in order (`path` = `url` before `?`):
1. `host === '127.0.0.1:<port>'` → continue. `host === 'localhost:<port>'` and GET and path not under `/api/` → redirect to `http://127.0.0.1:<port><url>`. Anything else → reject 403 `FORBIDDEN_HOST`.
2. Path not under `/api/` → allow.
3. `origin` present and not in `allowedOrigins` → 403 `FORBIDDEN_ORIGIN`.
4. `secFetchSite` present and not `same-origin` / `none` → 403 `FORBIDDEN_ORIGIN`.
5. POST whose `contentType` doesn't start with `application/json` → 415 `UNSUPPORTED_MEDIA_TYPE`.
6. Path `/api/unlock` → allow.
7. Cookie `aws_sessions` missing or not `secretsEqual` → 401 `LOCKED`.
8. Allow.

- [ ] **Step 1: Write failing tests** (`port 47820`, `allowedOrigins ['http://127.0.0.1:47820']`, secret `'s'.repeat(43)`)

- Host `'evil.example:47820'` → reject 403 `FORBIDDEN_HOST` (DNS rebinding).
- `'localhost:47820'` GET `/` → redirect `http://127.0.0.1:47820/`. `'localhost:47820'` GET `/api/sessions` → 403.
- Origin `https://evil.example` POST `/api/console` → `FORBIDDEN_ORIGIN`. `secFetchSite 'cross-site'` → `FORBIDDEN_ORIGIN`.
- POST `text/plain` → 415. GET `/api/sessions` without cookie → 401 `LOCKED`. With the right cookie → allow. With the wrong one → `LOCKED`.
- POST `/api/unlock` without cookie → allow. GET `/assets/app.js` without cookie → allow.
- `ensureSecret`:
  - creates a 43-char base64url secret, with file mode `0o600` and dir mode `0o700`;
  - a second call returns the same value;
  - a file pre-set to `0o644` ends `0o600`;
  - an empty file is regenerated.
- `secretsEqual('a','a')` is true; `secretsEqual('a','ab')` is false.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement both modules** — secret from `randomBytes(32).toString('base64url')`; regenerate if the stored value is shorter than 32 chars.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(server): add access secret and request guard"`

---

### Task 5: SSO portal, federation and CLI sign-in

**Files:**
- Create: `server/util/map-limit.ts`, `server/aws/portal.ts`, `server/aws/federation.ts`, `server/aws/login.ts`
- Test: `server/util/map-limit.test.ts`, `server/aws/portal.test.ts`, `server/aws/federation.test.ts`, `server/aws/login.test.ts`

**Interfaces:**
- Consumes: `Sender`, `AppError` (Task 3); `Partition`, `endpointsFor` (Task 1); `SsoSessionDef` (Task 2)
- Produces:

```ts
// map-limit.ts
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> // keeps order
// portal.ts
export function mapSsoError(e: unknown): AppError // name 'UnauthorizedException' -> TOKEN_EXPIRED; else AWS_ERROR `${name}: ${message}`
export async function listAccounts(sso: Sender, accessToken: string): Promise<Omit<AccountWithRoles, 'roles'>[]>
export async function listAccountRoles(sso: Sender, accessToken: string, accountId: string): Promise<string[]> // sorted
export async function listAccountsWithRoles(sso: Sender, accessToken: string, concurrency?: number): Promise<AccountWithRoles[]> // default 8, sorted by accountName
export async function getRoleCredentials(sso: Sender, accessToken: string, ref: RoleRef): Promise<RoleCredentials> // expiration epoch ms -> ISO
// federation.ts
export const ISSUER = 'aws-sessions'
export async function getSigninToken(creds: RoleCredentials, partition: Partition, fetchFn?: typeof fetch): Promise<string>
export function buildLoginUrl(partition: Partition, signinToken: string, destination: string, opts: { logoutFirst: boolean }): string
// login.ts
export function loginArgs(def: SsoSessionDef): string[]
export function loginCommand(def: SsoSessionDef): string             // 'aws ' + loginArgs(def).join(' ')
export async function isAwsCliAvailable(): Promise<boolean>          // execFile('aws', ['--version'])
export async function startLogin(def: SsoSessionDef, spawnFn?: typeof spawn): Promise<void>
```

- [ ] **Step 1: Write failing tests**

- `mapLimit` with limit 2 never has more than 2 in flight, and keeps the input order.
- Portal, fake `send` switching on `command.constructor.name`:
  - `ListAccountsCommand` is paginated over `nextToken`, called with `maxResults: 100`;
  - `listAccountsWithRoles` returns accounts sorted by name, each with sorted roles;
  - a thrown `{ name: 'UnauthorizedException' }` becomes `AppError` `TOKEN_EXPIRED`;
  - `getRoleCredentials` turns `expiration: 1765915200000` into `'2025-12-16T20:00:00.000Z'`.
- `getSigninToken`:
  - the fake fetch's URL starts with `https://signin.aws.amazon.com/federation?Action=getSigninToken&Session=`;
  - the decoded `Session` JSON has exactly `sessionId`, `sessionKey`, `sessionToken`;
  - `{ SigninToken: 'T' }` → `'T'`;
  - status 400 → `AppError` `AWS_ERROR`.
- `buildLoginUrl('aws', 'T', 'https://console.aws.amazon.com/console/home', { logoutFirst: false })` equals `https://signin.aws.amazon.com/federation?Action=login&Issuer=aws-sessions&Destination=https%3A%2F%2Fconsole.aws.amazon.com%2Fconsole%2Fhome&SigninToken=T`. With `logoutFirst: true`, it equals `https://signin.aws.amazon.com/oauth?Action=logout&redirect_uri=` followed by `encodeURIComponent` of that login URL.
- `loginArgs`:
  - with `ssoSessionNames ['corp']` → `['sso','login','--sso-session','corp']`;
  - legacy only → `['sso','login','--profile','<first legacy profile>']`.
- `startLogin`:
  - a fake spawn emitting `spawn` resolves, and was called with `('aws', args, { detached: true, stdio: 'ignore' })` and no `shell` option;
  - emitting `error` with `code 'ENOENT'` → `AppError` `LOGIN_UNAVAILABLE`.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** with `ListAccountsCommand`, `ListAccountRolesCommand` and `GetRoleCredentialsCommand` from `@aws-sdk/client-sso`. Paginate with manual `nextToken` loops, not SDK paginators, so fakes work.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(server): SSO portal listing, console federation and CLI sign-in"`

---

### Task 6: Organizations lookups

**Files:**
- Create: `server/aws/organizations.ts`
- Test: `server/aws/organizations.test.ts`

**Interfaces:**
- Consumes: `Sender` (Task 3), `OrgPaths` (Task 1)
- Produces:

```ts
export const IDENTITY_CENTER_PRINCIPAL = 'sso.amazonaws.com'
export async function describeManagementAccountId(org: Sender): Promise<string>         // DescribeOrganization -> Organization.MasterAccountId
export async function findDelegatedAdmin(org: Sender, servicePrincipal?: string): Promise<string | undefined> // ListDelegatedAdministrators, first Id
export async function walkOuPaths(org: Sender): Promise<OrgPaths>
```

- [ ] **Step 1: Write failing tests** with a fake sender modelling this tree:
  - Root (`r-1`, name `Root`), holding account `100000000001`;
  - OU `Prod` (`ou-p`), holding account `100000000002`, its account list split across two pages with `NextToken`;
  - OU `Data` under Prod (`ou-d`), holding account `100000000003`;
  - empty OU `Dev`.

  Expected `walkOuPaths` result: `{ '100000000001': 'Root', '100000000002': 'Root/Prod', '100000000003': 'Root/Prod/Data' }`.

  Also:
  - `describeManagementAccountId` → `'111111111111'`;
  - `findDelegatedAdmin` sends `ServicePrincipal: 'sso.amazonaws.com'` and returns the first `Id`, or `undefined` for an empty list.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** — breadth-first from the first root; for each parent, `ListAccountsForParentCommand` then `ListOrganizationalUnitsForParentCommand`, both with manual `NextToken` loops, sequential.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(server): Organizations discovery and OU path walk"`

---

### Task 7: AWS gateway (real and fake)

**Files:**
- Create: `server/aws/gateway.ts`, `server/aws/fake-gateway.ts`
- Test: `server/aws/gateway.test.ts`, `server/aws/fake-gateway.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3, 5, 6 exports; `buildDestination`, `partitionForRegion` (Task 1)
- Produces:

```ts
export interface AwsGateway {
  listSessions(): Promise<SessionInfo[]>
  startLogin(sessionId: SessionId): Promise<void>
  listAccounts(sessionId: SessionId): Promise<AccountWithRoles[]>
  consoleUrl(req: ConsoleRequest): Promise<string>
  credentials(req: RoleRequest): Promise<RoleCredentials>
  discoverOrg(req: OrgDiscoverRequest): Promise<OrgDiscoverResult>
  orgPaths(req: OrgPathsRequest): Promise<OrgPaths>
}
export interface RealGatewayDeps {
  loadSessions(): Promise<SsoSessionDef[]>          // re-read on every call; config edits need no restart
  tokens: TokenProvider
  ssoFor(region: string): Sender
  orgFor(creds: RoleCredentials, partition: Partition): Sender
  fetch: typeof fetch
  awsCliAvailable(): Promise<boolean>               // memoised by createDefaultDeps
  spawnLogin(def: SsoSessionDef): Promise<void>
}
export function createRealGateway(deps: RealGatewayDeps): AwsGateway
export function createDefaultDeps(o: { configPath: string; cacheDir: string }): RealGatewayDeps
export function createFakeGateway(now?: () => Date): AwsGateway   // fake-gateway.ts
```

Behaviour:
- Unknown `sessionId` → `UNKNOWN_SESSION`. SSO SDK errors go through `mapSsoError`.
- `consoleUrl`: role credentials → `getSigninToken` → `buildDestination(partitionForRegion(def.ssoRegion), req.region, req.service)` → `buildLoginUrl(..., { logoutFirst: !!req.logoutFirst })`.
- `discoverOrg`:
  1. For the first 5 candidates in order: get role credentials, then `describeManagementAccountId`. Stop at the first success.
  2. If every candidate fails → `ORG_DISCOVERY_FAILED` with the last error message.
  3. On the management account, list your roles and pick `preferredRoleName` if granted, else the first role.
  4. No role there → `delegatedIdentityCenterAccountId = managementAccountId`, `delegatedDetected: false`.
  5. Otherwise `findDelegatedAdmin` with that role's credentials: if found, use it with `delegatedDetected: true`; if not, fall back to the management account with `false`.
- `orgPaths`: reader role credentials → `walkOuPaths`.
- `createDefaultDeps`:
  - SSO, SSO-OIDC and Organizations clients use `{ maxAttempts: 8, retryMode: 'adaptive' }`;
  - Organizations uses region `endpointsFor(partition).orgRegion` and static credentials from `creds`.
- Fake gateway data:
  - Session `https://acme.awsapps.com/start`, name `acme`, region `eu-west-1`, token valid for 5 h. It has 14 accounts across `Root`, `Root/Prod`, `Root/Prod/Data`, `Root/Dev` and `Root/Sandbox`, with roles drawn from `AdministratorAccess`, `ReadOnlyAccess` and `Billing`. Management account `111111111111` (`acme-management`); delegated Identity Center account `222222222222` (`acme-identity`).
  - Session `https://legacy-corp.awsapps.com/start`, name `legacy-corp`, token expired. `startLogin` makes it valid 3 s later.
  - `consoleUrl` returns the unsigned `buildDestination(...)` URL. `credentials` returns `ASIAFAKEEXAMPLE` keys expiring in 1 h.

- [ ] **Step 1: Write failing tests** (all deps faked)

- `listSessions` maps each def to `SessionInfo`, with `canSignIn` reflecting `awsCliAvailable()` and `loginCommand` from `loginCommand(def)`.
- `listAccounts('nope')` → `UNKNOWN_SESSION`. The SSO fake throwing `{ name: 'UnauthorizedException' }` → `TOKEN_EXPIRED`. *(Review Focus 3)*
- `consoleUrl({ sessionId, accountId: '123456789012', roleName: 'Admin', region: 'eu-west-3', service: 'ec2' })` with `ssoRegion 'eu-west-1'`: the returned URL's `Destination` parameter decodes to `https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3`. With `logoutFirst: true`, the URL starts with `https://signin.aws.amazon.com/oauth?Action=logout&redirect_uri=`.
- `discoverOrg`:
  - Candidate 1 fails with `AccessDeniedException`; candidate 2 returns management `'111111111111'`. Management roles are `['AdministratorAccess','ReadOnlyAccess']` with preferred `'AdministratorAccess'`, and the delegated lookup returns `'222222222222'`. Expect `{ managementAccountId: '111111111111', delegatedIdentityCenterAccountId: '222222222222', delegatedDetected: true }`.
  - No delegated admin → delegated equals management, `delegatedDetected: false`.
  - 7 failing candidates → only 5 tried, then `ORG_DISCOVERY_FAILED`.
- Fake gateway (fake timers): `listSessions` has 2 sessions; `listAccounts` on `legacy-corp` → `TOKEN_EXPIRED`; after `startLogin` and advancing 3 s, its status is `valid`.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement both gateways**
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(server): AWS gateway with real and fake implementations"`

---

### Task 8: HTTP app, entry point, scripts, and the switch-accounts check

**Files:**
- Create: `server/app.ts`, `server/index.ts`
- Modify: `package.json` (scripts)
- Test: `server/app.test.ts`

**Interfaces:**
- Consumes: `AwsGateway` (Task 7), guard and secret (Task 4), `AppError`, `STATUS_BY_CODE` (Task 3), config constants (Task 1)
- Produces:

```ts
export interface AppOptions { gateway: AwsGateway; port: number; secret: string; allowedOrigins: string[]; staticDir?: string }
export async function buildApp(o: AppOptions): Promise<FastifyInstance>
```

Routes (JSON in/out; body schemas validated by Fastify):

| Route | Body / query | Reply |
|---|---|---|
| `GET /api/sessions` | — | `SessionInfo[]` |
| `POST /api/login` | `{ sessionId }` | 202 `{}` |
| `GET /api/accounts` | `?sessionId=` | `AccountWithRoles[]` |
| `POST /api/console` | `ConsoleRequest` | `ConsoleResponse` |
| `POST /api/credentials` | `RoleRequest` | `RoleCredentials` |
| `POST /api/org/discover` | `OrgDiscoverRequest` | `OrgDiscoverResult` |
| `POST /api/org/paths` | `OrgPathsRequest` | `OrgPaths` |
| `POST /api/unlock` | `{ secret }` | 204 + `Set-Cookie: unlockCookie(secret)`, or 401 `LOCKED` |

Validation:
- `accountId` matches `^\d{12}$`.
- `roleName` and `sessionId` are non-empty strings.
- `region`, when present, matches `^[a-z0-9-]+$`.
- `service`, when present, is a string of at most 200 chars.
- `candidates` is an array of at most 20 items.

Error handling:
- An `onRequest` hook runs `checkRequest`.
- Error handler: `AppError` → its status and `{ code, message }`; validation errors → 400 `BAD_REQUEST`; anything else → 500 `{ code: 'INTERNAL', message: 'Internal error' }`.
- `/api` replies carry `Cache-Control: no-store`. An unknown `/api/*` path → 404 JSON.

Static files (when `staticDir` is set):
- serve it with `@fastify/static`;
- `GET /unlock` and other non-`/api` GETs that aren't found → `index.html`.

`server/index.ts`:
- Flags: `--dev` (no static; allowed origins add `http://127.0.0.1:47821`), `--fake` (`createFakeGateway()`), `--no-open`.
- Port: `AWS_SESSIONS_PORT` or `47820`; print a warning when the env var is set.
- `ensureSecret(defaultSecretDir())`.
- Static dir: `fileURLToPath(new URL('../dist', import.meta.url))`, so it doesn't depend on the working directory. Not dev and `dist/index.html` missing → print `Run "npm run build" first` and exit 1.
- Listen on `127.0.0.1`.
- Print `AWS Sessions: http://127.0.0.1:<port>` and `Unlock this browser: <origin>/unlock#<secret>`. The origin is the dev origin with `--dev`.
- Open the unlock link unless `--no-open`: `open` on darwin, `xdg-open` on linux, nothing elsewhere.

Scripts:

```json
"dev": "concurrently -k -n server,web \"node --watch server/index.ts --dev --no-open\" \"vite\"",
"dev:fake": "concurrently -k -n server,web \"node --watch server/index.ts --dev --fake --no-open\" \"vite\"",
"start": "vite build && node server/index.ts",
"start:fake": "vite build && node server/index.ts --fake"
```

- [ ] **Step 1: Write failing tests** with `app.inject`: a stub gateway built from `vi.fn()`, `secret = 's'.repeat(43)`, headers `host: '127.0.0.1:47820'`, plus the cookie where noted.

- `GET /api/sessions` without cookie → 401 `{ code: 'LOCKED' }`.
- `POST /api/unlock` with the wrong secret → 401. With the right one → 204, and `set-cookie` contains `HttpOnly`, `SameSite=Strict` and `Max-Age=34560000`.
- With cookie: `GET /api/sessions` → 200 and `cache-control: no-store`.
- Host `evil.example:47820` → 403 `FORBIDDEN_HOST`. Host `localhost:47820` GET `/` → 307, `location: http://127.0.0.1:47820/`.
- `POST /api/console` with `accountId 'abc'` → 400 `BAD_REQUEST`.
- Gateway throwing `new AppError('TOKEN_EXPIRED', 'x')` → 401 `{ code: 'TOKEN_EXPIRED' }`. Throwing `new Error('boom')` → 500 `{ code: 'INTERNAL', message: 'Internal error' }`; the body doesn't contain `boom`.
- `staticDir` = temp dir holding `index.html`: `GET /unlock` → 200 HTML. `GET /api/nope` (with cookie) → 404 JSON.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement `server/app.ts`, `server/index.ts`, scripts**
- [ ] **Step 4: Run, expect PASS** — `npm test`, `npm run typecheck`
- [ ] **Step 5: Smoke run in fake mode**

Run: `npm run start:fake -- --no-open`. Then:
- `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:47820/api/sessions` → `401`.
- `curl -s -H "Cookie: aws_sessions=$(cat ~/.config/aws-sessions/secret)" http://127.0.0.1:47820/api/sessions` → JSON with `acme` and `legacy-corp`.

Stop the server.

- [ ] **Step 6: Check switching accounts in the console. This uses the user's real AWS; ask the user's go-ahead first.**

1. Run `npm start -- --no-open`.
2. With the cookie as above, `GET /api/sessions` and then `GET /api/accounts?sessionId=<encoded>` to pick two accounts A and B with a role each.
3. `POST /api/console` for A, then for B, both with `logoutFirst: false`.
4. In a **fresh** browser profile (Playwright), with no portal cookie, open A's URL, then B's URL in the same browser. Note whether B lands in account B, shows a "log out first" page, or something else.
5. Repeat with B's URL requested with `logoutFirst: true`.
6. Record the result in the spec under "Console sign-in" as a dated "Verified behaviour" paragraph.
7. Set `DEFAULT_LOGOUT_FIRST` (used in Task 9) to `true` if direct sign-in was refused and the logout chain worked. Set it to `false` if direct sign-in switched accounts.
8. If **neither** works, stop and report to the user before continuing.

- [ ] **Step 7: Commit** — `git commit -m "feat(server): HTTP API, static serving, entry point and scripts"` (include the spec note)

---

### Task 9: Browser settings schema, recents and settings store

**Files:**
- Create: `src/domain/settings-schema.ts`, `src/domain/recents.ts`, `src/stores/settings.ts`
- Test: `src/domain/settings-schema.test.ts`, `src/domain/recents.test.ts`, `src/stores/settings.test.ts`

**Interfaces:**
- Consumes: `AccountWithRoles`, `OrgPaths`, `SessionId` (Task 1)
- Produces:

```ts
// settings-schema.ts
export const SETTINGS_VERSION = 1
export const SETTINGS_KEY = 'aws-sessions:settings'
export const CORRUPT_BACKUP_KEY = 'aws-sessions:settings:corrupt'
export const MAX_RECENTS = 20
export const DEFAULT_LOGOUT_FIRST: boolean // value recorded in Task 8 Step 6
export type SortMode = 'name' | 'usage'
export type OrgReaderSource = 'management' | 'delegatedIdentityCenter'
export interface GlobalSettings { defaultRoleName?: string; defaultRegion?: string; defaultService?: string; logoutFirst: boolean; sortMode: SortMode }
export interface AccountPrefs { alias?: string; color?: string; icon?: string; defaultRegion?: string; defaultService?: string; ouPathOverride?: string; favorite?: boolean; lastRole?: string; openCount?: number; lastOpenedAt?: string }
export interface RecentEntry { accountId: string; roleName: string; at: string }
export interface OrgInfo { managementAccountId?: string; delegatedIdentityCenterAccountId?: string; delegatedDetected?: boolean; detectedAt?: string }
export interface OrgReader { source: OrgReaderSource; accountId: string; roleName: string }
export interface SessionSettings {
  org?: OrgInfo; orgReader?: OrgReader
  orgPaths?: { fetchedAt: string; byAccount: OrgPaths }
  accountsCache?: { fetchedAt: string; accounts: AccountWithRoles[] }
  accounts: Record<string, AccountPrefs>; recents: RecentEntry[]
}
export interface Settings { version: 1; selectedSessionId?: SessionId; global: GlobalSettings; sessions: Record<SessionId, SessionSettings> }
export class SettingsError extends Error {}
export function createDefaultSettings(): Settings
export function emptySession(): SessionSettings
export function migrate(raw: unknown): Settings          // throws SettingsError
export function loadSettings(storage: Storage): Settings
export function parseImport(text: string): Settings     // throws SettingsError
// recents.ts
export function recordOpen(s: SessionSettings, accountId: string, roleName: string, now: Date): void
// stores/settings.ts
export const useSettingsStore: StoreDefinition // setup store exposing:
//   settings: Ref<Settings>
//   session(id: SessionId): SessionSettings          (creates an empty one if missing)
//   accountPrefs(id: SessionId, accountId: string): AccountPrefs
//   selectSession(id: SessionId): void
//   setGlobal(patch: Partial<GlobalSettings>): void
//   updateAccount(id: SessionId, accountId: string, patch: Partial<AccountPrefs>): void // undefined value deletes the key
//   toggleFavorite(id: SessionId, accountId: string): void
//   recordOpen(id: SessionId, accountId: string, roleName: string, now?: Date): void
//   setAccountsCache(id: SessionId, accounts: AccountWithRoles[], now?: Date): void
//   setOrg(id: SessionId, org: OrgInfo): void
//   setOrgReader(id: SessionId, reader: OrgReader): void
//   setOrgPaths(id: SessionId, byAccount: OrgPaths, now?: Date): void
//   exportJson(): string
//   importJson(text: string): void                    // throws SettingsError
```

- [ ] **Step 1: Write failing tests** (happy-dom `localStorage`, cleared in `beforeEach`; `setActivePinia(createPinia())`)

- `createDefaultSettings()` → `{ version: 1, global: { logoutFirst: DEFAULT_LOGOUT_FIRST, sortMode: 'name' }, sessions: {} }`.
- `migrate({ version: 1, sessions: { s: { accounts: {} } } })` fills `global` defaults and `recents: []`.
- `migrate({ version: 2 })`, `migrate('x')` and `migrate(null)` throw `SettingsError`.
- `loadSettings` with stored `'{oops'` → returns defaults, and `localStorage.getItem(CORRUPT_BACKUP_KEY) === '{oops'`. *(Review Focus 4)*
- `parseImport('hello')` throws `SettingsError` with message `'Not a valid JSON file'`.
- `recordOpen`:
  - the first open sets `lastRole`, `openCount 1` and `lastOpenedAt`;
  - reopening the same pair moves it to the front without a duplicate, and `openCount` becomes 2;
  - 21 distinct opens leave 20 entries, newest first.
- Store:
  - after `updateAccount(s, a, { alias: 'X' })` and `await nextTick()`, `localStorage[SETTINGS_KEY]` contains `"alias":"X"`;
  - `updateAccount(s, a, { alias: undefined })` removes the key;
  - `importJson(exportJson())` round-trips;
  - `importJson('{"version":9}')` throws, and state is unchanged.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** — persistence uses `watch(settings, …, { deep: true })` to write `JSON.stringify` to `localStorage[SETTINGS_KEY]`. Initial state comes from `loadSettings(localStorage)`.
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(web): versioned browser settings store with recents"`

---

### Task 10: Account listing logic (names, OU paths, sort, filter, tree)

**Files:**
- Create: `src/domain/listing.ts`
- Test: `src/domain/listing.test.ts`

**Interfaces:**
- Consumes: `AccountWithRoles` (Task 1); `SessionSettings`, `AccountPrefs`, `SortMode`, `RecentEntry` (Task 9)
- Produces:

```ts
export const NO_OU = '__no_ou__'
export interface AccountView { account: AccountWithRoles; prefs: AccountPrefs; displayName: string; ouPath?: string }
export interface OuNode { id: string; name: string; count: number; children: OuNode[] } // id = full path or NO_OU
export interface ListFilter { query: string; ouNode?: string }
export function effectiveOuPath(accountId: string, s: SessionSettings): string | undefined // override ?? orgPaths
export function buildAccountViews(accounts: AccountWithRoles[], s: SessionSettings): AccountView[]
export function sortViews(views: AccountView[], mode: SortMode): AccountView[]
export function matchesFilter(v: AccountView, f: ListFilter): boolean
export function buildOuTree(views: AccountView[]): OuNode[]
export function favoriteViews(views: AccountView[]): AccountView[]          // favorites present in the list, sorted by name
export function recentItems(s: SessionSettings, views: AccountView[]): { view: AccountView; roleName: string; at: string }[]
```

- [ ] **Step 1: Write failing tests**

- `displayName` is the alias if set, else `accountName`. An `ouPathOverride` beats the fetched path.
- Sort by `'name'` is case-insensitive (`alpha`, `beta`, `Gamma`). Sort by `'usage'`: `openCount` descending, ties broken by name.
- `matchesFilter`, all case-insensitive:
  - query `'9012'` matches account `123456789012`;
  - query `'prod/data'` matches path `Root/Prod/Data`;
  - the query matches the alias.
- `ouNode 'Root/Prod'` matches `Root/Prod` and `Root/Prod/Data` but **not** `Root/Production`. `ouNode NO_OU` matches only accounts without a path.
- `buildOuTree` for paths `Root`, `Root/Prod`, `Root/Prod/Data` plus one account without a path → `[Root(count 3) > Prod(2) > Data(1), NO_OU(1, name 'No OU')]`. Children are sorted by name; `NO_OU` comes last and only when present.
- A favorite or a recent whose account is not in `views` is left out. *(Review Focus 5)*

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(web): account listing, sorting, filtering and OU tree"`

---

### Task 11: Role resolution, OU reader helpers, key formats, icon names

**Files:**
- Create: `src/domain/resolve.ts`, `src/domain/org.ts`, `src/domain/keys.ts`, `src/domain/icons.ts`
- Test: `src/domain/resolve.test.ts`, `src/domain/org.test.ts`, `src/domain/keys.test.ts`, `src/domain/icons.test.ts`

**Interfaces:**
- Consumes: Task 1 types; `AccountPrefs`, `GlobalSettings`, `SessionSettings`, `OrgInfo`, `OrgReaderSource` (Task 9)
- Produces:

```ts
// resolve.ts
export function resolveOneClickRole(roles: string[], prefs: AccountPrefs, defaultRoleName?: string): string | undefined
export function resolveDestination(prefs: AccountPrefs, global: GlobalSettings): { region?: string; service?: string }
// org.ts
export const MAX_DISCOVERY_CANDIDATES = 5
export function discoveryCandidates(s: SessionSettings, accounts: AccountWithRoles[], defaultRoleName?: string): RoleRef[]
export function defaultReaderRole(roles: string[], defaultRoleName?: string): string | undefined
export function readerAccountId(source: OrgReaderSource, org: OrgInfo): string | undefined
// keys.ts
export function profileNameFor(ref: RoleRef): string                    // `${accountId}_${roleName}`
export function formatEnvExports(c: RoleCredentials): string
export function formatCredentialsFile(c: RoleCredentials, profileName: string): string
// icons.ts
export function extractIconNames(css: string): string[]                 // unique, sorted
export async function loadIconNames(): Promise<string[]>               // dynamic import('@mdi/font/css/materialdesignicons.css?raw')
```

- [ ] **Step 1: Write failing tests**

- `resolveOneClickRole`:
  - `(['A','B'], { lastRole: 'B' }, 'A')` → `'B'`;
  - `(['A'], { lastRole: 'Gone' }, 'A')` → `'A'` *(Review Focus 5)*;
  - `(['A','B'], {}, 'C')` → `undefined`;
  - `(['Only'], {}, undefined)` → `'Only'`.
- `resolveDestination`: the account's region with no account service + global service `'ec2'` → `{ region: account's, service: 'ec2' }`. With nothing set → `{}`.
- `discoveryCandidates`:
  - the first item is the account and role of `recents[0]`;
  - then accounts, by name, that hold the default role, with no repeated account;
  - then the first role of any remaining accounts;
  - at most 5 items;
  - a recent whose account is gone is skipped.
- `defaultReaderRole(['ReadOnly','Admin'], 'Admin')` → `'Admin'`. `defaultReaderRole(['ReadOnly'], 'Admin')` → `'ReadOnly'`.
- `readerAccountId('delegatedIdentityCenter', { managementAccountId: '1', delegatedIdentityCenterAccountId: '2' })` → `'2'`. With `'management'` → `'1'`.
- `formatEnvExports` gives exactly:

  ```
  export AWS_ACCESS_KEY_ID="AK"
  export AWS_SECRET_ACCESS_KEY="SK"
  export AWS_SESSION_TOKEN="ST"
  ```

  `formatCredentialsFile(c, '123456789012_Admin')` gives exactly:

  ```
  [123456789012_Admin]
  aws_access_key_id=AK
  aws_secret_access_key=SK
  aws_session_token=ST
  ```

- `extractIconNames('.mdi-account::before{content:"\\F0004"}.mdi-account-box::before{}.mdi-account::before{}')` → `['account','account-box']`.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** — `git commit -m "feat(web): role resolution, OU reader helpers, key formats and icon names"`

---

### Task 12: API client, runtime store, unlock flow and app shell

**Files:**
- Create: `src/api/client.ts`, `src/unlock.ts`, `src/stores/aws.ts`, `src/stores/view.ts`, `src/composables/useNotify.ts`, `src/components/AppBar.vue`, `src/components/SessionPicker.vue`, `src/components/LockedScreen.vue`
- Modify: `src/App.vue`, `src/main.ts`
- Test: `src/api/client.test.ts`, `src/unlock.test.ts`, `src/stores/aws.test.ts`

**Interfaces:**
- Consumes: Task 1 types; `useSettingsStore` (Task 9); `discoveryCandidates`, `defaultReaderRole`, `readerAccountId` (Task 11)
- Produces:

```ts
// api/client.ts
export class ApiError extends Error { readonly status: number; readonly code: ErrorCode | 'NETWORK' }
export const LOCKED_EVENT = 'aws-sessions:locked'
export interface Api {
  sessions(): Promise<SessionInfo[]>; login(sessionId: SessionId): Promise<void>
  accounts(sessionId: SessionId): Promise<AccountWithRoles[]>
  console(req: ConsoleRequest): Promise<ConsoleResponse>; credentials(req: RoleRequest): Promise<RoleCredentials>
  orgDiscover(req: OrgDiscoverRequest): Promise<OrgDiscoverResult>; orgPaths(req: OrgPathsRequest): Promise<OrgPaths>
  unlock(secret: string): Promise<void>
}
export function createApi(fetchFn?: typeof fetch): Api
export const api: Api
// unlock.ts
export async function handleUnlock(loc: Location, hist: History, a: Pick<Api, 'unlock'>): Promise<'not-unlock-page' | 'unlocked' | 'failed'>
// composables/useNotify.ts
export function useNotify(): { notify(text: string, color?: 'error' | 'success' | 'info'): void; queue: Ref<unknown[]> }
// stores/view.ts — useViewStore: { query: Ref<string>; ouNode: Ref<string | undefined> } (not persisted)
// stores/aws.ts — useAwsStore (not persisted):
//   sessions: Ref<SessionInfo[]>; accounts: Ref<AccountWithRoles[]>; locked: Ref<boolean>
//   loading: Ref<{ sessions: boolean; accounts: boolean; org: boolean }>; loginPending: Ref<boolean>; accountsError: Ref<ApiError | undefined>
//   currentSession: ComputedRef<SessionInfo | undefined>
//   init(): Promise<void>; loadSessions(): Promise<void>; selectSession(id: SessionId): Promise<void>
//   loadAccounts(opts?: { force?: boolean }): Promise<void>; signIn(): Promise<void>
//   discoverOrg(): Promise<void>; refreshOrgPaths(): Promise<void>
//   setReader(source: OrgReaderSource, roleName?: string): Promise<void>
```

Behaviour:
- **`createApi`:**
  - non-2xx with an `ApiErrorBody` → `ApiError(status, code, message)`; non-JSON or a network failure → code `'NETWORK'`;
  - `LOCKED` additionally dispatches `window` event `LOCKED_EVENT`;
  - POSTs send `Content-Type: application/json`;
  - `accounts` uses `?sessionId=${encodeURIComponent(id)}`.
- **`handleUnlock`:** pathname `/unlock` → read the secret from `hash.slice(1)`, call `hist.replaceState(null, '', '/')` **before** awaiting, then `unlock`.
- **`currentSession`:** the session with `settings.selectedSessionId` if it's listed; else the first with a valid token; else the first.
- **`loadAccounts`:**
  1. Show `accountsCache` at once.
  2. Fetch fresh accounts and `setAccountsCache`.
  3. If the session has neither `org` nor `orgReader`, call `discoverOrg()`, at most once per session per page load.
  4. `TOKEN_*` errors set `accountsError`, which the UI shows as the Sign in prompt.
- **`signIn`:** `api.login`, then poll `loadSessions` every 3000 ms until the current token is `valid`, for at most 300000 ms. Then `loadAccounts`.
- **`discoverOrg`:**
  1. Call `api.orgDiscover` with candidates from `discoveryCandidates` and `preferredRoleName` = the global default role.
  2. `setOrg` with `detectedAt`.
  3. If there's no reader yet, set it to `{ source: 'management', accountId: managementAccountId, roleName: defaultReaderRole(<roles of that account>, global.defaultRoleName) }`.
  4. Then `refreshOrgPaths()`.
- **`setReader`:** account from `readerAccountId`; role is the given one or `defaultReaderRole`; then `refreshOrgPaths()`.

UI:
- **`App.vue`:** `init()` on mount. While `locked`, show `LockedScreen`, which says "Locked — open the link printed by `npm start`". Otherwise show `AppBar`, a left `v-navigation-drawer` (filled in Task 13), `v-main`, and a `v-snackbar-queue` bound to `useNotify`.
- **`SessionPicker`:** a `v-select` of sessions. A token chip shows `valid · 5h12` / `expired` / `missing`. A "Sign in" button appears when the token isn't valid and `canSignIn` is true. Otherwise the `loginCommand` is shown with a copy button.
- **`AppBar`:** title, `SessionPicker`, search field bound to `useViewStore().query`, settings button (dialog in Task 14).

- [ ] **Step 1: Write failing tests**

- Client:
  - a 401 `{code:'LOCKED'}` rejects with `ApiError` code `LOCKED` and fires `LOCKED_EVENT`;
  - a 502 with an HTML body → code `'NETWORK'`;
  - `accounts('https://x.awsapps.com/start')` requests `/api/accounts?sessionId=https%3A%2F%2Fx.awsapps.com%2Fstart`.
- `handleUnlock`:
  - `/unlock#abc` → `replaceState` called with `'/'`, `unlock('abc')`, result `'unlocked'`;
  - `/` → `'not-unlock-page'`;
  - `unlock` rejecting → `'failed'`.
- aws store, with `vi.mock('../api/client')` and fake timers:
  - `currentSession` falls back to the first valid session when the selected id is unknown;
  - `loadAccounts` exposes the cached accounts before the fetch resolves, then the fresh ones;
  - the first `loadAccounts` with no org triggers `orgDiscover` once, and sets the reader to `management` with the default role;
  - `signIn` polls until `valid`, then loads accounts;
  - `signIn` stops polling after 300000 ms.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement the modules and components**
- [ ] **Step 4: Run, expect PASS** — `npm test`, `npm run typecheck`
- [ ] **Step 5: Browser check in fake mode**

Run `npm run dev:fake`. With Playwright:
1. Open `http://127.0.0.1:47821/` → the locked screen.
2. Open the printed `/unlock#…` link → the app bar shows `acme` with a valid chip.
3. Pick `legacy-corp` → expired, with "Sign in".
4. Click it → valid within about 5 s.
5. Reload → `legacy-corp` is still selected.

- [ ] **Step 6: Commit** — `git commit -m "feat(web): API client, unlock flow, session picker and sign-in"`

---

### Task 13: Main screen: OU tree, favorites, recents, account list, one-click, keys

**Files:**
- Create: `src/composables/useOpenConsole.ts`, `src/components/OuTree.vue`, `src/components/FavoritesBar.vue`, `src/components/RecentList.vue`, `src/components/AccountList.vue`, `src/components/AccountRow.vue`, `src/components/AccountAvatar.vue`, `src/components/KeysDialog.vue`
- Modify: `src/App.vue`
- Test: `src/composables/useOpenConsole.test.ts`

**Interfaces:**
- Consumes: `api`, `ApiError` (Task 12); `useSettingsStore` (Task 9); `useAwsStore`, `useViewStore`, `useNotify` (Task 12); listing (Task 10); `resolveOneClickRole`, `resolveDestination`, key formats (Task 11)
- Produces:

```ts
export interface OpenConsoleDeps { api: Pick<Api, 'console'>; open: (url: string, target: string) => Window | null; notify: (text: string, color?: 'error') => void }
export function useOpenConsole(deps?: Partial<OpenConsoleDeps>): {
  openConsole(sessionId: SessionId, account: AccountWithRoles, roleName?: string): Promise<'opened' | 'choose-role' | 'blocked' | 'failed'>
}
```

`openConsole`:
1. `roleName ?? resolveOneClickRole(account.roles, prefs, global.defaultRoleName)`. If none → `'choose-role'`; the row expands its role list.
2. `tab = open('', '_blank')` **synchronously**, before any await. If `null` → notify `'Pop-up blocked: allow pop-ups for 127.0.0.1:47820'` → `'blocked'`.
3. `api.console({ sessionId, accountId, roleName, ...resolveDestination(prefs, global), logoutFirst: global.logoutFirst })`.
4. Then `tab.opener = null`, `tab.location.href = url`, `settings.recordOpen(...)` → `'opened'`.
5. On error: `tab.close()`, notify with the error message → `'failed'`.

UI:
- **`OuTree`:** a `v-treeview` of `buildOuTree(views)` showing counts. Selecting a node sets `useViewStore().ouNode`; clicking it again clears it.
- **`FavoritesBar`:** cards in the account color, showing `AccountAvatar` and the display name. Click → one-click.
- **`RecentList`:** the top 20 `recentItems`, as `display name · role · relative time` with a ▶ button. Click → `openConsole` with that role.
- **`AccountList`:**
  - header "All accounts (N)" with a Name/Usage toggle bound to `settings.global.sortMode`, and a refresh button calling `loadAccounts({ force: true })`;
  - rows are the filtered and sorted views;
  - "No accounts in this session" when the fresh list is empty, and "No match" when only filters hide everything.
- **`AccountRow`:**
  - avatar, display name, the AWS name small underneath when an alias is set, account id, OU path;
  - star toggle; edit button (opens the Task 14 dialog, emitted as an event for now);
  - click → one-click;
  - expander with one ▶ chip per role, a "last" badge on `prefs.lastRole`, and a 🔑 button per role.
- **`KeysDialog`:** calls `api.credentials`. Shows the expiration, and two read-only blocks (`formatEnvExports` and `formatCredentialsFile` with `profileNameFor`), each with a copy button.
- Accounts loading and errors:
  - while loading, show skeleton rows;
  - on `TOKEN_*`, show a card "Your SSO session has expired" with the Sign in button;
  - with no sessions at all, show a card pointing to `aws configure sso`.

- [ ] **Step 1: Write failing tests** for `useOpenConsole` (fake `open` returning `{ location: { href: '' }, opener: {}, close: vi.fn() }`)

- `open` is called before the `api.console` promise resolves (use a deferred promise).
- On success: `href` is the returned URL; `opener` is `null`; settings `lastRole` and `recents[0]` are updated.
- `api.console` receives `region`/`service` from the account prefs, falling back to global, and `logoutFirst` from global.
- `api.console` rejects → `close` called, `notify` called with the error message, result `'failed'`.
- `open` returns `null` → `'blocked'`, and `api.console` is not called.
- No resolvable role → `'choose-role'`, and `open` is not called.

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement the composable and components**
- [ ] **Step 4: Run, expect PASS** — `npm test`, `npm run typecheck`
- [ ] **Step 5: Browser check in fake mode** (`npm run dev:fake`, Playwright, unlocked)

1. With no default role set: clicking a single-role account opens a tab whose URL starts with `https://console.aws.amazon.com/`. Clicking a multi-role account expands its roles, and clicking the `AdministratorAccess` chip opens a tab.
2. That account now appears in Recent with `AdministratorAccess`, and the chip shows the "last" badge. A second click on the account row opens directly.
3. Starring adds it to Favorites, and that survives a reload.
4. Usage sort puts it first.
5. Selecting `Root/Prod` in the tree narrows the list, and the search `prod` matches by OU.
6. 🔑 shows `ASIAFAKEEXAMPLE` exports.

- [ ] **Step 6: Commit** — `git commit -m "feat(web): account list, favorites, recents, OU tree, one-click console and keys"`

---

### Task 14: Account edit dialog, settings dialog, export/import

**Files:**
- Create: `src/components/AccountEditDialog.vue`, `src/components/IconPicker.vue`, `src/components/RegionSelect.vue`, `src/components/ServiceSelect.vue`, `src/components/SettingsDialog.vue`, `src/domain/backup.ts`
- Modify: `src/components/AccountRow.vue`, `src/components/AppBar.vue`, `src/components/OuTree.vue`
- Test: `src/domain/backup.test.ts`

**Interfaces:**
- Consumes: `REGIONS`, `SERVICES` (Task 1); stores (Tasks 9, 12); `loadIconNames` (Task 11)
- Produces:

```ts
// domain/backup.ts
export function backupFileName(now: Date): string   // 'aws-sessions-settings-YYYY-MM-DD.json'
export function downloadText(name: string, text: string): void // Blob + temporary <a download>
```

UI:
- **`RegionSelect`:** an autocomplete over `REGIONS` (`id — label`), clearable.
- **`ServiceSelect`:** a combobox over `SERVICES` (`label`, value `id`) that also accepts free text, which is stored as typed. Clearable.
- **`IconPicker`:**
  - a dialog with a search field over `loadIconNames()`, loaded on first open with a spinner meanwhile;
  - a virtual-scroll grid of `mdi-<name>` icons;
  - the stored value is `mdi-<name>`.
- **`AccountEditDialog`:**
  - alias, with the AWS name shown as a hint;
  - color: a `v-color-picker` with swatches plus "none";
  - icon: `IconPicker` plus "none";
  - default region (`RegionSelect`), default service (`ServiceSelect`);
  - OU path override, with the fetched path as placeholder;
  - Save calls `updateAccount` (empty strings become `undefined`); Cancel discards.
- **`SettingsDialog`:**
  - **Defaults:**
    - default role name: a combobox of the union of role names in the current account list;
    - default region and service;
    - switch "Sign out of the current console session before opening another" bound to `global.logoutFirst`.
  - **Organization (current session):**
    - a radio between "Management account" and "Identity Center delegated admin". Each option shows the detected account id and name, or "not detected". The delegated option is marked "(same as management)" when `delegatedDetected` is false;
    - a role select over that account's roles;
    - buttons "Detect" (`discoverOrg`) and "Refresh OU paths" (`refreshOrgPaths`), with errors shown inline;
    - when detection failed, an account autocomplete to pick the account by hand. It sets `orgReader` (`source` from the radio, chosen `accountId`, `defaultReaderRole` of that account), then calls `refreshOrgPaths()`.
  - **Backup:**
    - "Export" downloads `exportJson()`;
    - "Import" opens a file input, then a confirmation dialog "Replace all current settings?", then `importJson`;
    - a `SettingsError` shows its message in an error toast.
- `OuTree` header: a refresh icon calling `refreshOrgPaths` when a reader is set.

- [ ] **Step 1: Write failing test** — `backupFileName(new Date('2026-12-16T10:00:00Z'))` → `'aws-sessions-settings-2026-12-16.json'`.
- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement the components and `backup.ts`**
- [ ] **Step 4: Run, expect PASS** — `npm test`, `npm run typecheck`
- [ ] **Step 5: Browser check in fake mode**

1. Edit an account: alias `Prod Data`, red color, icon `database`, region `eu-west-3`, service `ec2`. The row and its favorite card update.
2. One-click on it opens `https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3`; the fake gateway returns the unsigned destination.
3. Set OU override `Root/Custom` → the tree shows `Custom`.
4. Settings → switch the reader to Identity Center delegated admin → `222222222222` is shown, and paths are refetched.
5. Export → a file downloads. Import a text file containing `hello` → error toast, settings unchanged. Import the exported file → settings unchanged and still working.

- [ ] **Step 6: Commit** — `git commit -m "feat(web): account edit dialog, settings, OU reader choice and backup"`

---

### Task 15: README and end-to-end verification

**Files:**
- Modify: `README.md`

README sections:
- **What it is.**
- **Requirements:** Node ≥ 24, AWS CLI v2, SSO configured in `~/.aws/config`.
- **Commands:** `npm install`; `npm start` (and what the unlock link does); `npm run dev`; `npm run dev:fake` / `npm run start:fake`.
- **Where data lives:**
  - browser `localStorage` at `http://127.0.0.1:47820`. Changing the port or host means a fresh store, so use Export/Import;
  - the secret file and its purpose;
  - the token cache refresh.
- **Security model:** localhost bind, Host/Origin checks, secret cookie.
- **Console account switching:** the behaviour found in Task 8.

- [ ] **Step 1: Write the README**
- [ ] **Step 2: Full automated checks** — `npm test` (all PASS), `npm run typecheck` (no errors), `npm run build` (succeeds)
- [ ] **Step 3: Real end-to-end check (user's go-ahead first; signs into real accounts)**

Do this in a **fresh browser profile** with no portal cookie, and only a valid CLI SSO token:
1. `npm start` → the unlock link opens and the app unlocks.
2. Pick a session → its accounts are listed.
3. Open the console on a chosen region and service → it lands correctly.
4. Open a second account → it switches according to `logoutFirst`.
5. Copy keys → `aws sts get-caller-identity` with the exported variables shows the right account and role.
6. Settings → Detect → the management and delegated accounts are shown → the OU tree fills in.
7. Restart the server → the bookmark `http://127.0.0.1:47820/` still works, with no new unlock.
8. `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:47820/api/sessions` → `401`.

- [ ] **Step 4: Commit** — `git commit -m "docs: README with usage, data and security notes"`
