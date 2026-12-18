# Portal features, December 2026

Asked for: features 1 to 6 of the suggestion list (not 7, the expiry notification; not 8, starting at login), and the
engineering items (CI, browser tests in the repo, a Windows installer). Cross-session search is off by default.

Everything stays as it is: settings in the browser only, no write to `~/.aws`, the server bound to 127.0.0.1.

## 1. Keep the account list in the browser

- The page already shows the saved copy at once. What wastes time is reading the whole list again on every page load and
  session switch (one call per account: 43 s for 326 accounts).
- The copy is read again only when it is older than **one hour**, when the session is not signed in (so the sign-in
  prompt still shows), or on **Refresh**.
- The list header says how old the copy is ("Updated 12 min ago").

## 2. Keyboard launcher

- **Ctrl-K** (⌘K on a Mac), or **/** outside a text field, opens "Open an account".
- With no text: recently opened account and role pairs, then favorites. With text: accounts whose name, AWS name,
  account ID, OU path, tags or session match every word, best match first (name start, word start, then anywhere; then
  usage).
- ↑ ↓ move, Enter opens the console with the role the row shows (the one-click role); → or Enter on an account without
  one lists its roles; ← goes back; Esc closes.

## 3. All sessions

- The session menu gets **All sessions** (shown when there are two sessions or more). Off by default; picking a session
  turns it off. Saved in the browser.
- In that mode the account list, favorites, recently opened, the filter, the side panel and the launcher cover every
  session; each account shows its session's name. The side panel's tree starts with one node per session.
- Every session's list follows rule 1. A session that needs a sign-in gets its own notice with **Sign in**.
- The top bar shows "Session: All sessions" without the status and user name, which belong to one session. Settings
  (Organization) stay on the last session picked.

## 4. AWS CLI profiles

- Each role gets **CLI profile** next to **Access keys**; the favorites panel gets **CLI profiles** for all of them
  (each with its one-click role; favorites without one are listed as skipped).
- A dialog shows the `[profile …]` blocks, ready to copy: `sso_session` (or `sso_start_url` and `sso_region` for
  a session without an `sso-session` section), `sso_account_id`, `sso_role_name`, and `region` when a default region
  applies.
- Name: `<display name>.<role>`, lower case, `[a-z0-9._-]`. The server lists the profiles already in the config
  (names, account, role; nothing else): a profile that already exists for the same account and role is named instead of
  repeated, and a new name never collides with an existing one (a duplicate section stops every aws command).
- The app copies only; it never writes the config.

## 5. Links per account

- Edit account gets a **Links** list: label, service or console path, optional region, optional role.
- A full console URL pasted as the path is turned into its path and region.
- Links show on the account row and the favorite card; a click opens that page (with the link's role, else the
  one-click role; without either, a message says to pick a role for the link).

## 6. Tags

- Edit account gets **Tags** (free text, suggestions from the tags already used).
- Tags show as badges on the account row; the filter and the launcher match them; the side panel lists the tags with
  their counts, and a click filters on one. They are part of Export and Import like every account setting.

## Engineering

- **Browser tests** with `@playwright/test` in `e2e/`, against `aws portal --fake` on its own port, with a scratch
  config and secret (`npm run test:e2e`).
- **CI** (GitHub Actions): type check, web tests, Python tests, installer tests and browser tests on Linux; Python and
  installer tests on Windows; on a `v*` tag, build the archive and attach it to a GitHub release.
- **Windows installer** `install.ps1`, the same steps as `install.sh` (`;` separates the plugin path on Windows),
  shipped in the archive.
