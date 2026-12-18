# The new console look ("one-theme") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle AWS Sessions to the AWS console's new compact look: light top bar, a toolbar with the side-panel toggle and breadcrumbs, the one-theme colors, Inter, 4 px controls and 2 px containers, in light and dark.

**Architecture:** Colors stay in the Vuetify themes (`src/plugins/aws-theme.ts`), read by `src/styles/cloudscape.css` as `rgb(var(--v-theme-<name>))`; other tokens and component overrides stay in that stylesheet. Layout changes live in the existing components plus one new `AwsToolbar.vue`, a second Vuetify app bar under the top bar.

**Tech Stack:** Vue 3.5, Vuetify 4.4 (CSS layers), Pinia, Vitest 5 (happy-dom for `src/**`), `@fontsource-variable/inter`.

**Spec:** `docs/superpowers/specs/2026-12-17-aws-one-theme-design.md` (its color table is the source of every value below).

## Global Constraints

- No Amazon font files and no AWS artwork in the repository; nothing loaded from the network.
- Font stack: `"Ember Modern Text UI", "Amazon Ember", Inter, "Helvetica Neue", Roboto, Arial, sans-serif` (body and headings).
- WCAG AA in both modes: 4.5:1 for text, 3:1 for borders of controls and icon-only toggles.
- Headings and buttons weight 500; bold 700 only for the side panel's title and current item.
- Buttons and inputs 30 px high, radius 4 px; containers, cards, modals, alerts radius 2 px; badges radius 16 px.
- The `primary` theme color is the **accent** (`#295eff` / `#7598ff`: switches, radios, progress, focus); main buttons use the new `button-primary` color (`#262420` / `#e3e1de`).
- Commands: `npx vitest run <file>`, `npm test`, `npm run typecheck`, `npm run build`; browser checks on a fake instance: `AWS_SESSIONS_PORT=47830 node server/index.ts --fake --no-open`.

## Review Focus

- Dark mode: the new pairs (toolbar toggle, active segment, column headers, main buttons) must stay readable. Test: Task 1's contrast pairs.
- Narrow screens (< 1280 px): the toolbar toggle opens the overlay, and × gives the focus back to it. Test: Task 4.
- A long session name or deep OU path in the 36 px toolbar: one line, cut with an ellipsis, never wrapping. Test: Task 3's stylesheet rule.
- Switching Visual mode with the page open: the top bar follows (no fixed dark theme on it). Test: Task 3.
- Account colors (card stripe, avatar) still visible on the flatter cards. Test: Task 5's stylesheet rule.

---

### Task 1: One-theme colors

**Files:**
- Modify: `src/plugins/aws-theme.ts`, `src/plugins/aws-theme.test.ts`
- Modify: `src/App.vue:97`, `src/components/AccountEditDialog.vue:107`, `src/components/SessionPicker.vue:74`, `src/components/SettingsDialog.vue:224,237`, `src/components/KeysDialog.vue:45` (`color="primary"` on flat buttons → `color="button-primary"`)

**Interfaces:**
- Produces theme colors (both modes) read by later tasks: every existing name, plus `button-normal-bg`, `button-normal-text`, `button-primary`, `button-primary-hover`, `on-button-primary`, `toggle-open`, `on-toggle-open`, `column-header`, `segment-active`, `on-segment-active`.

- [ ] **Step 1: Rewrite the value tests** in `aws-theme.test.ts` for the spec's table. Light `toMatchObject`:

```ts
{ background: '#f9f9f9', 'on-background': '#201e1b', surface: '#ffffff', 'on-surface': '#201e1b',
  primary: '#295eff', 'on-primary': '#ffffff', error: '#db0000', info: '#295eff', success: '#00802f', warning: '#855900',
  heading: '#161512', 'text-body-secondary': '#6f6b63', 'text-muted': '#6f6b63', link: '#201e1b', 'link-hover': '#295eff',
  interactive: '#4c4942', 'interactive-hover': '#161512', 'border-input': '#949088', 'border-divider': '#e3e1de',
  'border-divider-secondary': '#eeedeb', 'button-hover-bg': '#f8f8f7', 'item-hover-bg': '#f3f3f1', 'item-selected-bg': '#f5f7ff',
  'status-info-bg': '#f5f7ff', 'status-success-bg': '#effff1', 'status-warning-bg': '#fffde5', 'status-error-bg': '#fff5f5',
  'top-nav': '#f9f9f9', 'on-top-nav': '#161512', focus: '#295eff', 'badge-grey': '#6f6b63',
  'button-normal-bg': '#f9f9f9', 'button-normal-text': '#3e3b35', 'button-primary': '#262420', 'button-primary-hover': '#3e3b35',
  'on-button-primary': '#f9f9f9', 'toggle-open': '#5c7fff', 'on-toggle-open': '#ffffff', 'column-header': '#4c4942',
  'segment-active': '#f5f7ff', 'on-segment-active': '#1b1a17' }
```

Dark: `background '#100f0d'`, `'on-background' '#bab7b0'`, `surface '#161512'`, `'on-surface' '#bab7b0'`, `primary '#7598ff'`, `'on-primary' '#161512'`, `error '#ff7a7a'`, `info '#94afff'`, `success '#aeffa8'`, `warning '#fbd332'`, `heading '#eeedeb'`, `'text-body-secondary' '#aca9a2'`, `'text-muted' '#aca9a2'`, `link '#cbc9c3'`, `'link-hover' '#7598ff'`, `interactive '#e3e1de'`, `'interactive-hover' '#f9f9f9'`, `'border-input' '#6f6b63'`, `'border-divider' '#2f2d28'`, `'border-divider-secondary' '#262420'`, `'button-hover-bg' '#262420'`, `'item-hover-bg' '#1b1a17'`, `'item-selected-bg' '#100f0d'`, status backgrounds `'#000833' '#001401' '#191100' '#1f0000'`, `'top-nav' '#100f0d'`, `'on-top-nav' '#eeedeb'`, `focus '#5c7fff'`, `'badge-grey' '#6f6b63'`, `'button-normal-bg' '#201e1b'`, `'button-normal-text' '#cbc9c3'`, `'button-primary' '#e3e1de'`, `'button-primary-hover' '#f3f3f1'`, `'on-button-primary' '#161512'`, `'toggle-open' '#7598ff'`, `'on-toggle-open' '#161512'`, `'column-header' '#bab7b0'`, `'segment-active' '#7598ff'`, `'on-segment-active' '#161512'`.

Extend the 4.5:1 pairs with `['button-normal-text', 'button-normal-bg']`, `['on-button-primary', 'button-primary']`, `['on-button-primary', 'button-primary-hover']`, `['column-header', 'background']`, `['on-segment-active', 'segment-active']`, `['on-background', 'background']`, and add a 3:1 loop over `['on-toggle-open', 'toggle-open']`, `['border-input', 'background']`, `['border-input', 'surface']`. Keep the existing pairs (`link-hover` on `button-hover-bg`, statuses on their backgrounds, `on-top-nav` on `top-nav`…).

- [ ] **Step 2:** `npx vitest run src/plugins/aws-theme.test.ts` → FAIL on the old values.
- [ ] **Step 3:** Set the values in `aws-theme.ts`; update its header comment (one-theme, from the console's saved page, 2026-12-17; the dark warning keeps `#fbd332`, see the spec). Change the six flat `color="primary"` buttons to `color="button-primary"`; leave `color="primary"` on progress bars, switches, radios and checkboxes.
- [ ] **Step 4:** `npx vitest run src/plugins/aws-theme.test.ts` → PASS; `npm test` → all pass (fix any test that pinned an old color by name, to the new value).
- [ ] **Step 5:** Commit `feat(web): one-theme colors for light and dark`.

### Task 2: Font, type scale and control shapes

**Files:**
- Modify: `package.json` (add `@fontsource-variable/inter`, remove `@fontsource/open-sans`), `src/plugins/vuetify.ts`, `src/styles/cloudscape.css` (Tokens, Typography, Buttons, Segmented control, Tooltips, Text fields, Dropdown menus, Cards and dialogs, alerts/flash/badges), `src/styles/cloudscape.test.ts`, `README.md` (Credits)

**Interfaces:**
- Consumes: Task 1's color names.
- Produces: CSS variables `--aws-radius-button: 4px`, `--aws-radius-input: 4px`, `--aws-radius-dropdown: 4px`, `--aws-radius-container: 2px`, `--aws-radius-alert: 2px`, `--aws-radius-badge: 16px`, `--aws-control-height: 30px`; `--aws-shadow-container: 0 0 1px 1px #ebebeb, 0 1px 8px 2px rgba(0, 0, 0, 0.12)` (dark `0 1px 8px 2px rgba(0, 0, 0, 0.6)`). Icon buttons with `variant="outlined"` are the bordered 30 px squares (used by Tasks 4 and 5).

- [ ] **Step 1: Failing stylesheet tests** in `cloudscape.test.ts` (with the existing `rule()` helper):

```ts
it('uses the console font, Inter as the bundled stand-in', () => {
  expect(rule(':root')['--v-font-body']).toBe(
    `"Ember Modern Text UI", "Amazon Ember", Inter, "Helvetica Neue", Roboto, Arial, sans-serif`)
  expect(rule(':root')['--v-font-heading']).toBe(rule(':root')['--v-font-body'])
})
it('draws one-theme shapes: 4 px controls, 2 px containers, pill badges', () => {
  expect(rule(':root')).toMatchObject({ '--aws-radius-button': '4px', '--aws-radius-input': '4px',
    '--aws-radius-container': '2px', '--aws-radius-alert': '2px', '--aws-radius-badge': '16px', '--aws-control-height': '30px' })
})
it('fills main buttons with the near-black button color, normal ones with a grey border', () => {
  expect(rule('.v-btn--variant-flat.bg-button-primary:hover')['background-color']).toContain('--v-theme-button-primary-hover')
  expect(rule('.v-btn--variant-outlined')).toMatchObject({ border: '1px solid rgb(var(--v-theme-border-input))',
    color: 'rgb(var(--v-theme-button-normal-text))', background: 'rgb(var(--v-theme-button-normal-bg))' })
})
it('sets headings and buttons in weight 500', () => {
  for (const h of ['.aws-h1', '.aws-h2', '.aws-h3', '.aws-h4']) expect(rule(h)['font-weight'], h).toBe('500')
  expect(rule('.v-btn')['font-weight']).toBe('500')
})
it('marks the active segment with the segment colors', () => {
  expect(rule('.v-btn-group .v-btn.v-btn--active')).toMatchObject({
    background: 'rgb(var(--v-theme-segment-active)) !important', color: 'rgb(var(--v-theme-on-segment-active)) !important' })
})
```

And in a new `src/plugins/vuetify-font.test.ts`: `import source from './vuetify.ts?raw'`; expect it to contain `'@fontsource-variable/inter'` and not `'open-sans'`.

- [ ] **Step 2:** Run both files → FAIL.
- [ ] **Step 3:** `npm install --save @fontsource-variable/inter` and `npm uninstall @fontsource/open-sans`; in `vuetify.ts` import `@fontsource-variable/inter` and its italic file in place of the four Open Sans imports; `VBtn` defaults drop `rounded: 'pill'` (radius comes from the stylesheet). In the stylesheet: the tokens above; type scale per the spec (page title 24/30, container title 20/24, section 18/22, small heading 16/20, all weight 500; `.v-btn` weight 500); buttons 30 px, padding 0 12 px, 1 px borders: normal = outlined with the Task 1 normal colors (hover `button-hover-bg`, border `interactive`), main = `.bg-button-primary` (hover `button-primary-hover`); `.v-btn--icon.v-btn--variant-outlined` = 30 px bordered square, radius 4 px; text buttons stay text in `link` color. Segmented control: 1 px `border-input` wrapper radius 4 px, 28 px segments, active = segment colors, weight 500. Fields 30 px (`--v-input-control-height`), radius 4 px. Menus and tooltips radius 4 px; modals radius 2 px. Alerts and flash messages: radius 2 px, status background, `border-left: 4px solid` in the status color, other borders none. Badges pill.
- [ ] **Step 4:** Both files PASS; `npm test`, `npm run typecheck`, `npm run build` clean. Update README Credits: Inter (SIL OFL 1.1, bundled through Fontsource) replaces Open Sans; the console fonts are named first in the stack and used only if installed.
- [ ] **Step 5:** Commit `feat(web): Inter, one-theme type scale and control shapes`.

### Task 3: Light top bar and the toolbar

**Files:**
- Create: `src/components/AwsToolbar.vue`, `src/components/AwsToolbar.test.ts`
- Modify: `src/components/AwsTopNav.vue`, `src/components/AwsTopNav.test.ts`, `src/components/aws/AwsBreadcrumbs.vue`, `src/components/PageHeader.vue`, `src/App.vue`, `src/styles/cloudscape.css` (Page shell), `src/styles/cloudscape.test.ts`

**Interfaces:**
- Consumes: `useViewStore()` → `navigationOpen`, `setNavigationOpen(open: boolean)`, `ouNode`; `breadcrumbTrail(sessionName, ouNode): Crumb[]`; `AwsBreadcrumbs` (`items`, `@select`).
- Produces: `AwsToolbar` (no props): the toggle button with `aria-label` "Open navigation" / "Close navigation", `aria-expanded`, class `aws-toolbar__toggle--open` while open. Task 4 focuses `[aria-label="Open navigation"]`, now only in the toolbar.

- [ ] **Step 1: Failing tests.** `AwsToolbar.test.ts` (mount inside `VApp`, `stubScreen(true)` from `src/test-utils/screen.ts`):
  - "toggles the side panel and says so": open by default → toggle `aria-label="Close navigation"`, `aria-expanded="true"`, has `aws-toolbar__toggle--open`; click → `useViewStore().navigationOpen === false`, label "Open navigation", `aria-expanded="false"`, class gone.
  - "shows where the list is and widens the filter from a crumb": with session `acme` current and `view.ouNode = 'Root/Prod'`, the crumbs read `AWS Sessions / acme / Accounts / Prod` (separators `aria-hidden="true"`, text `/`); clicking "Accounts" sets `view.ouNode` to `undefined`.
  - `AwsTopNav.test.ts` "has no navigation toggle, and follows the page theme": at both widths no `[aria-label$=" navigation"]`; the app bar has no `v-theme--dark` class under the light theme.
  - `cloudscape.test.ts` "keeps the toolbar crumbs on one line": `rule('.aws-toolbar .aws-breadcrumbs ol')` has `flex-wrap: nowrap`, and `rule('.aws-breadcrumbs li')` keeps `min-width: 0` with ellipsis on the crumb text.
- [ ] **Step 2:** Run the three files → FAIL.
- [ ] **Step 3:** `AwsToolbar.vue`: a `v-app-bar` (flat, height 36, `color="background"`, class `aws-toolbar`, bottom 1 px divider) holding the toggle (`v-btn` icon `menu`, 28 px, radius 4 px; open = `toggle-open` / `on-toggle-open` colors) and `AwsBreadcrumbs` from `breadcrumbTrail(aws.currentSession?.name, view.ouNode)`, `@select="(node) => (view.ouNode = node)"`. `AwsBreadcrumbs`: separator `<span aria-hidden="true" class="aws-breadcrumbs__separator">/</span>`; links body color underlined, hover accent; current crumb heading color. `AwsTopNav`: no toggle, no `theme="dark"`, height 44, `color="top-nav"`, 1 px divider below; utilities (user, session menu, status, settings) separated by 1 px `border-divider` vertical rules. `PageHeader`: drop the breadcrumbs and the description; `h1` "Accounts", then the filter. `App.vue`: `<AwsTopNav>` then `<AwsToolbar />` before `<SideNavigation />`.
- [ ] **Step 4:** The three files PASS; `npm test` (update `AwsTopNav`/`SideNavigation` tests that expected the old toggle placement only as far as Task 4 needs), typecheck, build.
- [ ] **Step 5:** Commit `feat(web): light top bar, toolbar with the side-panel toggle and breadcrumbs`.

### Task 4: Side panel and its header

**Files:**
- Modify: `src/components/SideNavigation.vue`, `src/components/SideNavigation.test.ts`, `src/components/OuTree.vue`, `src/styles/cloudscape.css` (side navigation)

**Interfaces:**
- Consumes: Task 3's toolbar toggle (`[aria-label="Open navigation"]`).
- Produces: none for later tasks.

- [ ] **Step 1: Failing tests** in `SideNavigation.test.ts` (replace the strip tests):
  - "closes completely on a wide screen and gives the focus to the toolbar toggle": `stubScreen(true)`, mount `VApp` > (`AwsToolbar`, `SideNavigation`); click the panel's "Close navigation" → `navigationOpen` false, no `.aws-side-nav` in the DOM, no element `.aws-side-nav-strip`, `document.activeElement` is the toolbar's "Open navigation"; clicking it brings `.aws-side-nav` back.
  - "opens over the page on a narrow screen from the toolbar, and × gives the focus back": `stubScreen(false)`; click the toolbar toggle → `.aws-side-nav` present; click the panel's "Close navigation" → closed and focus on the toolbar toggle.
  - "names the session above Organization": `.aws-side-nav__context` text is the current session's name; `h2` text "Organization".
- [ ] **Step 2:** `npx vitest run src/components/SideNavigation.test.ts` → FAIL.
- [ ] **Step 3:** `SideNavigation.vue`: no rail, no strip; `:model-value="view.navigationOpen"`; `@update:model-value` still only acts below the breakpoint; `setOpen(false)` focuses `[aria-label="Open navigation"]`. `OuTree.vue` header: `<span class="aws-side-nav__context">{{ session name }}</span>` above `h2` "Organization" (16/20, weight 700, heading color), refresh and "‹"/× on the right. Stylesheet: items 14 px body color, rows about 28 px; the current item (`.v-list-item--active`, `.aws-side-nav__all--active`) weight 700 in heading color with no background; expand triangles use the filled caret icons; counts in `text-muted`. Remove the `.aws-side-nav-strip` rules.
- [ ] **Step 4:** PASS; `npm test`, typecheck, build.
- [ ] **Step 5:** Commit `feat(web): console-style side panel, toggled from the toolbar`.

### Task 5: Containers, cards, table and rows; final check

**Files:**
- Modify: `src/styles/cloudscape.css` (containers, cards, kv, table, account rows), `src/styles/cloudscape.test.ts`, `src/components/AccountList.vue` (refresh `variant="outlined"`), `README.md` (look description), `docs/superpowers/specs/2026-12-17-aws-one-theme-design.md` ("Found while building")

**Interfaces:**
- Consumes: Task 1 colors, Task 2 variables and the outlined icon button.

- [ ] **Step 1: Failing tests** in `cloudscape.test.ts`:
  - "flattens containers to the one-theme shape": `rule('.aws-container')` has `border-radius: var(--aws-radius-container)` and `box-shadow: var(--aws-shadow-container)`.
  - "divides table column headers like the console": `rule('.aws-table th + th')` sets a `border-left`/pseudo-element divider in `border-divider`; `rule('.aws-table th')` color `rgb(var(--v-theme-column-header))`, weight 500.
  - "keeps the account color visible on cards": `rule('.aws-card--striped::before')` still paints `var(--aws-card-stripe)`, and `rule('.aws-card')` has `border-radius: var(--aws-radius-container)`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Containers: surface background, radius 2 px, container shadow (dark adds a 1 px `border-divider` border), padding 20 px, header 12 px above / 8 px below, title 20/24 weight 500 with the counter. Cards: radius 2 px, 1 px divider border, no shadow, stripe kept. Table: header in `column-header` color weight 500 with 1 px dividers between headers (half the row height), rows about 32 px. Account rows: vertical padding 4–6 px so each line is about 32 px. `AccountList`'s refresh becomes `variant="outlined"`. README: describe the look (light top bar, toolbar with the side-panel toggle and breadcrumbs, collapsing the panel from the toolbar or its "‹").
- [ ] **Step 4:** PASS; `npm test`, typecheck, build.
- [ ] **Step 5: Browser check** on the fake instance, light and dark, 1440 px and 1024 px, against the user's screenshots: top bar, toolbar toggle and crumbs, side panel header and current item, page title and filter, the three containers, buttons (main near-black, normal grey-bordered, header refresh bordered), segmented sort, a dialog, alerts and a flash message, the Visual mode switch, keyboard focus on the new pieces; network requests only to `127.0.0.1`. Note what differs in the spec's "Found while building".
- [ ] **Step 6:** Commit `feat(web): one-theme containers, cards, table and rows`.
