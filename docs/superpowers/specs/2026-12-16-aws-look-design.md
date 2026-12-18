# AWS look and feel — design

Date: 2026-12-16. Builds on `2026-12-16-aws-sessions-design.md` (the app itself).

## Intent

The user lives in the AWS console. They asked for the app to "match perfectly to AWS
styles: fonts, icons, and layouts", so that it reads as part of the same toolset rather
than as a Material Design app. The console is built with **Cloudscape** (AWS's
open-source design system, "visual refresh" theme). Cloudscape's components exist only
for React; the user chose to **keep Vue 3 + Vuetify and restyle it** (option 1), knowing
the result is close to the console, not identical.

Success: someone who uses the console daily sees the console's chrome, typography,
icons, buttons, form fields, containers, tables and modals, in light and dark, and
finds every feature where they would look for it in the console or in the IAM Identity
Center access portal.

## Goals

- Cloudscape typography, icons, spacing, radii, borders, shadows and component shapes
  on every screen, in both themes (the colors are already Cloudscape's).
- Console page structure: dark top navigation, side navigation, breadcrumbs, page
  header, containers.
- Account list laid out like the access portal's (the page the app replaces).

## Non-goals

- No React, no Cloudscape components, no change to server, API, stores' behavior or
  domain logic. Same features, same one-click flow.
- No Amazon Ember font and no AWS logo or wordmark: Amazon does not license them for
  other products, and the app must not pass for an AWS product. It keeps its name and
  gets a neutral product icon.
- Per-account icons stay on the Material Design Icons set (Cloudscape's 150 icons are
  too few to pick from); stored settings keep working unchanged.
- No new settings (density, theme switch): the theme keeps following the system.

## Anti-goals (a failure even if it looks right)

- A feature that becomes harder to reach, or one-click access that needs more clicks.
- Dark mode, keyboard use, focus rings or WCAG AA contrast that get worse.
- Any network request for fonts or icons: the app stays fully local.

## Approaches considered

1. **Restyle Vue + Vuetify (chosen by the user).** Keep the stack; reproduce the look
   with Cloudscape's tokens, font and icon artwork. Close, not exact; every Vuetify
   widget needs overrides.
2. React rewrite of the screens with Cloudscape components: exact, but drops the
   Vue/Vuetify stack the user asked for. Not chosen.
3. Cloudscape's global CSS on top of Vuetify: rejected; it styles Cloudscape's own
   markup, not Vuetify's, so it would add weight without matching anything.

## Decided

### Foundations

- **Tokens:** values come from `@cloudscape-design/design-tokens` (visual refresh,
  the version already used for colors). Comfortable density: controls 32 px high,
  spacing scale 4/8/12/16/20/24/32 px.
- **Font:** Open Sans (the font Cloudscape ships), bundled from `@fontsource/open-sans`
  (weights 400 and 700, normal and italic), set through Vuetify 4's `--v-font-body` and
  `--v-font-heading`. Monospace: Cloudscape's stack (`Monaco, Menlo, Consolas, …`).
- **Type scale (Cloudscape):** body 14/20, small 12/16; page title 24/30 bold;
  container title 20/24 bold; section title 18/22 bold; small heading 16/20 bold;
  counters `(14)` in the counter color, normal weight. No uppercase anywhere.
- **Icons:** Cloudscape's icon artwork (Apache-2.0), only the icons the app uses,
  vendored as SVG with their source version and license recorded. Drawn the Cloudscape
  way: 16 px, `currentColor`, stroke 2 px. Registered as Vuetify's **default** icon set,
  including Vuetify's internal aliases (expand, close, dropdown, clear, checkbox,
  radio…). Names starting with `mdi-` still render from Material Design Icons, which
  keeps per-account icons working.
- **Shapes:** buttons pill-shaped (radius 20 px), bold, no elevation; normal button =
  2 px accent border and accent text, primary = filled accent; icon buttons = plain
  grey glyph. Inputs, selects, dropdowns: radius 8 px, 1 px border. Containers, cards
  and modals: radius 16 px with Cloudscape's container shadow, no Material elevation.
  Alerts: radius 12 px, 2 px status border, tinted background, status icon. Badges:
  radius 4 px. Checkboxes, radios and toggles drawn like Cloudscape's.

### Layout

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ▣ AWS Sessions                          Session: acme ▾ (● Valid, 3 h)  ⚙    │ top nav, #0f141a in both themes
├─────────────────────┬────────────────────────────────────────────────────────┤
│ Organization     ⟳  │ AWS Sessions › acme › Accounts › Prod                  │ breadcrumbs
│ ─────────────────── │ [flash messages, sticky]                               │
│ All accounts    14  │ Accounts                                               │ page header (h1)
│ ▾ Root          14  │ Open the console or get keys for any account of acme.  │ description
│   ▸ Prod         5  │ [🔍 Filter by name, account ID or OU      ] 5 matches  │ text filter
│   ▾ Dev          8  │ [alerts]                                               │
│     Data         2  │ ╭ Favorites (4) ────────────────────────────────────╮  │ container + cards
│                     │ │ ▌card╮ ▌card╮ ▌card╮ ▌card╮  (▌ = account color)    │  │
│                     │ ╰───────────────────────────────────────────────────╯  │
│                     │ ╭ Recently opened (5) ──────────────────────────────╮  │ container + table
│                     │ │ Account          Role              Opened          │  │
│                     │ ╰───────────────────────────────────────────────────╯  │
│                     │ ╭ All accounts (14)      [⟳] [ Name | Usage ]       ╮  │ container, portal list
│                     │ │ ▸ (A) shop-dev                            ☆  ✎  │  │
│                     │ │       300000000004 | Prod/Data                       │  │
│                     │ │ ▾ (B) api-…                               ★  ✎  │  │
│                     │ │       Admin ↗   last used    Access keys 🔑        │  │
│                     │ │       ReadOnly ↗             Access keys 🔑        │  │
│                     │ ╰───────────────────────────────────────────────────╯  │
└─────────────────────┴────────────────────────────────────────────────────────┘
```

- **Top navigation** (dark in both themes, as in the console): product icon and name
  on the left; on the right the **session selector** as a utility dropdown, showing
  each session with a Cloudscape status indicator (valid / expires soon / expired),
  then the Sign in action when needed, then the Settings icon.
- **Side navigation** (collapsible, like the console's): header "Organization" with
  the refresh action; "All accounts" first, then the OU tree drawn like Cloudscape's
  tree view, with counts. The selected node is bold and accent-colored.
- **Breadcrumbs** show where the list is: `AWS Sessions › <session> › Accounts` and the
  selected OU path; each crumb is clickable and widens the filter to that level.
- **Page header:** "Accounts" (h1) and a one-line description, then the **text
  filter** (the console's filter look, with "N matches"), so the search stays at the
  top of the page as it is today; the access portal also puts its filter above the
  list. Status alerts (expired token, errors, settings recovery) sit under it, styled
  as Cloudscape alerts with their actions on the right.
- **Favorites:** a container of Cloudscape-style cards. Each card: avatar and name (a
  link: one click opens the console), last role, account ID, and a "Roles" dropdown
  button. An account with a color shows it as a 4 px stripe along the card's left
  edge and on its avatar; Cloudscape cards are neutral, but the color is a cue the user
  set on purpose (production in red, say), so it stays visible. Rows and the recent
  table show it on the avatar.
- **Recently opened:** a container with a Cloudscape-style table: Account (link that
  opens that role), Role, Opened (relative time).
- **All accounts:** a container whose header holds the title with counter, the refresh
  icon button and the Name/Usage sort as a segmented control. Each account is an
  expandable row like the access portal's: name as a link (one click), account ID and
  OU path on the second line, favorite and edit icon buttons on the right; expanded, it
  lists each role as a link with the external icon, a "last used" badge, and an
  "Access keys" link. Favorites and Recently opened stay hidden while filtering (the
  earlier ruling).
- **Modals** (settings, account edit, access keys, import confirmation): Cloudscape
  modal look; title, close icon, content in Cloudscape form fields (label above the
  control, description and error text below), footer buttons on the right ("Cancel"
  as a link button, the main action as primary). Access keys shown in Cloudscape code
  boxes with copy buttons.
- **Flash messages** replace Material snackbars: Cloudscape flashbar look, pinned to
  the top of the content area (sticky, like the console's sticky notifications) and
  drawn above modals, so a message raised from a modal or a scrolled list is seen.
  Several messages stack, newest first. Success and info close after 5 s, like today's
  snackbars, so they never pile up; errors and warnings stay until dismissed.
- **Copy feedback** is inline, as Cloudscape's copy-to-clipboard does: a "Copied"
  popover next to the copy button, not a flash message.
- **Locked screen:** a centered container with the lock icon, title and instructions.

### How it is built

- One global stylesheet of CSS variables for both themes (tokens beyond colors) plus
  the overrides of Vuetify components; Vuetify `defaults` set variants, densities and
  radii so templates stay plain.
- Small Vue wrappers only where Vuetify's structure differs from Cloudscape's:
  container with header (title, counter, description, actions), form field (label
  above), status indicator, badge, breadcrumbs, flash messages.
- Existing behavior tests keep passing; changed labels or structure update their tests.

## Verification

- Unit tests for the parts with logic: icon name resolution (Cloudscape name, Vuetify
  alias, `mdi-` passthrough, unknown name), breadcrumb trail from the OU filter, flash
  message queue, and the token values the stylesheet depends on (pinned as the colors
  are today, with the WCAG AA check extended to the new text/background pairs).
- Browser check in fake mode, light and dark, at 1440 px and 1024 px: every flow
  (one click, choose a role, keys, edit, settings, import, filter, OU tree, sort,
  sign-in prompt, locked screen, recovery alert) still works, keyboard focus is visible,
  and nothing requests a remote font or icon.
- Side-by-side screenshots against Cloudscape's public demos (top navigation, side
  navigation, table, cards, modal, form) to compare shapes and spacing.

## Calls made while writing (please check)

- Console chrome around an access-portal-style account list.
- Dark top navigation in both themes; side navigation holds the OU tree.
- Breadcrumbs carry the OU filter and widen it when clicked.
- The text filter sits in the page header, above Favorites.
- Account colors stay visible: card stripe and avatar.
- Flash messages: sticky, above modals, success/info auto-close after 5 s, errors
  stay; copy feedback inline.
- Open Sans from a bundled package, no Amazon Ember, no AWS logo.

## Left to the builder

- Exact CSS selectors and how far each Vuetify component is overridden.
- Whether the side navigation collapses into a drawer below a breakpoint.
- The neutral product icon.
- Which Cloudscape icon stands in for each Material icon used in the app chrome.

## Found while building

- Vuetify declares its CSS layer order in `vuetify/styles`; `main.ts` must import the Vuetify
  plugin before any component, or Vuetify's reset outranks every component style.
- Dialogs and menus render outside `.v-application`, so the type scale and the focus ring are
  global rules rather than scoped to the app.
- Cloudscape's segmented control no longer uses the `color-border-segment-*` tokens (deprecated):
  the selected segment is filled with the primary color, inside a 1 px input-colored outline.
- Cloudscape marks the current side-navigation item with bold accent text only, no background.
- Compared with the public Cloudscape demos: resource-name links in tables, cards and lists,
  and breadcrumb links, are underlined at rest; table column headers use the secondary text
  color; cards have a 1 px `color-border-card` outline.
