# AWS Sessions: the new console look ("one-theme")

Status: approved in conversation on 2026-12-17. Updates
`2026-12-16-aws-look-design.md`; what this document does not change stays as decided
there.

## Intent

The AWS console moved to a new, more compact look (seen on the CodeBuild "Build
projects" page, December 2026). The app copies the console's look so that it feels
native next to it; it should follow the console again. Source of truth: the user's
screenshots of that page and the design tokens of its saved copy (Cloudscape's
`awsui-one-theme`, resolved below).

## Goals

- Light top bar, then a toolbar row with the side-panel toggle and the breadcrumbs.
- Side panel drawn like the console's: a small context line above a title, the "‹"
  collapse button, expand triangles, the current item in bold dark text.
- The one-theme colors (warm greys, the new blue), shapes (4 px buttons and inputs,
  2 px containers) and density (30 px controls, tighter spacing), in light and dark.
- Every feature, keyboard path and the Visual mode switch keep working.

## Non-goals

- New features, or changes to what the app does.
- The console's own widgets the app has no use for (search box, service menu, region
  menu, help panel, notifications).

## Anti-goals (a failure even if it looks right)

- Shipping Amazon's fonts or AWS artwork: Ember Modern is not licensed for this.
- Losing contrast: text and its background keep WCAG AA (4.5:1, 3:1 for large text
  and controls), in both modes.
- A remote font or icon request: everything stays bundled.

## Approaches

1. **Restyle in place (chosen):** new token values in the Vuetify themes and the
   stylesheet, the layout pieces rebuilt in the existing Vue components. Same stack as
   the first look; the tests that pin colors and styles move with it.
2. Cloudscape's own components: React only; the app is Vue. Ruled out.
3. Colors and font only: leaves the old layout, which is most of what changed in the
   console. Ruled out.

## Decided

### Font

- **Inter** (SIL Open Font License), bundled from `@fontsource-variable/inter`
  (normal and italic), replacing Open Sans. The stack names the console's fonts first,
  used only if installed on the machine: `"Ember Modern Text UI", "Amazon Ember",
  Inter, "Helvetica Neue", Roboto, Arial, sans-serif`. Monospace unchanged.
- Type scale (one-theme): body 14/20, small 12/16; page title 24/30; container title
  20/24; section title 18/22; small heading 16/20. **Headings and buttons weight 500**
  (bold 700 only for the side panel's title and current item, as in the console).

### Colors (one-theme values; light / dark)

| Role | Light | Dark |
|---|---|---|
| Page, top bar, toolbar, side panel | `#f9f9f9` | `#100f0d` |
| Containers, cards, modals, inputs | `#ffffff` | `#161512` (inputs `#100f0d`) |
| Body text | `#201e1b` | `#bab7b0` |
| Headings, current breadcrumb | `#161512` | `#eeedeb` |
| Secondary text, counters, labels | `#6f6b63` | `#aca9a2` |
| Links (underlined) | `#201e1b` | `#cbc9c3` |
| Link hover, accent, focus ring, checked controls | `#295eff` | `#7598ff` (focus `#5c7fff`) |
| Icon buttons (interactive) | `#4c4942`, hover `#161512` | `#e3e1de`, hover `#f9f9f9` |
| Dividers / secondary dividers | `#e3e1de` / `#eeedeb` | `#2f2d28` / `#262420` |
| Input and normal-button borders | `#949088` | `#6f6b63` |
| Normal button: background / text | `#f9f9f9` / `#3e3b35` | `#201e1b` / `#cbc9c3` |
| Primary button: background (hover) / text | `#262420` (`#3e3b35`) / `#f9f9f9` | `#e3e1de` (`#f3f3f1`) / `#161512` |
| Selected item, active segment background | `#f5f7ff` | `#100f0d` (segment `#7598ff`, text `#161512`) |
| Dropdown item hover | `#f3f3f1` | `#1b1a17` |
| Side-panel toggle when open: background / icon | `#5c7fff` / `#ffffff` | `#7598ff` / `#161512` |
| Table column headers | `#4c4942` | `#bab7b0` |
| Status info / success / warning / error text | `#295eff` / `#00802f` / `#855900` / `#db0000` | `#94afff` / `#aeffa8` / `#fbd332`* / `#ff7a7a` |
| Status backgrounds (info / success / warning / error) | `#f5f7ff` / `#effff1` / `#fffde5` / `#fff5f5` | `#000833` / `#001401` / `#191100` / `#1f0000` |

\* The saved page resolves the dark warning text to `#001a99`, unreadable on a dark
background (most likely a rule this extraction did not layer); the dark warning keeps
today's `#fbd332`.

### Shapes and density

- Buttons: 30 px high, radius 4 px, 1 px border, padding 0 12 px, weight 500. Normal
  and primary as in the table. Icon buttons in headers (refresh) are bordered 30 px
  squares like the console's; inline icon buttons (star, edit, copy, close) stay plain
  glyphs. Link buttons ("Cancel") stay text.
- Inputs, selects, comboboxes, filter: 30 px high, radius 4 px, 1 px border.
- Segmented controls (sort, visual mode): 1 px `#949088` border, radius 4 px, active
  segment as in the table.
- Containers, cards and modals: radius 2 px; containers keep the console's soft
  shadow (`0 0 1px 1px #ebebeb, 0 1px 8px 2px rgba(0,0,0,.12)`; dark
  `0 1px 8px 2px rgba(0,0,0,.6)` with a `#2f2d28` border); cards inside a container: 1 px
  divider border, no shadow.
- Alerts and flash messages: radius 2 px, tinted status background, a 4 px status
  bar on the left instead of the full border.
- Badges: pill (radius 16 px). Focus ring: 2 px accent, radius 4 px.
- Spacing: the console's scale (4/8/12/16/20/24/32), container padding 20 px, header
  12 px above and 8 px below; table rows and account rows tightened to about 32 px per
  line.

### Layout

```
┌ [key] AWS Sessions ·········· jane.doe │ Session: acme ▾ │ ✓ Valid · 4h │ ⚙ ┐  top bar, 44 px
├ [▣] AWS Sessions / acme / Accounts / Prod ───────────────────────────────┤  toolbar, 36 px
│ acme                 ⟳ ‹ │ Accounts                                         │  page title
│ Organization             │ [🔍 Filter by name, account ID or OU   ] 5 matches│
│ ──────────────────────── │ [alerts]                                         │
│ All accounts          14 │ ┌ Favorites (3) ────────────────────────────────┐│
│ ▼ Root                14 │ └───────────────────────────────────────────────┘│
│   ▶ Prod               5 │ ┌ Recently opened (1) ──────────────────────────┐│
│   **Dev**              4 │ ┌ All accounts (14)   [⟳] [Name|Account ID|Usage]┐│
└──────────────────────────┴──────────────────────────────────────────────────┘
```

- **Top bar** (light, as the console's now): page background, 1 px divider below.
  Product mark (the key, on the accent blue) and name on the left; on the right the
  user, the Session menu, the session status and Settings, separated by 1 px vertical
  dividers, as the console separates its utilities. No navigation button any more.
- **Toolbar**: the side-panel toggle first (a 28 px square; accent-filled while the
  panel is open, a plain icon while closed; "Open navigation" / "Close navigation",
  `aria-expanded`), then the breadcrumbs with "/" separators: links in body color,
  underlined; the current crumb plain in heading color. The breadcrumbs leave the page
  header.
- **Side panel**: no collapsed strip any more: closed, it is gone and the toolbar
  toggle brings it back, at every width (overlay below 1280 px, as today). The
  remembered wide-screen choice stays. Header: the session name as the small context
  line, "Organization" as the title (bold), the refresh and "‹" buttons (× on narrow
  screens) on the right; the progress under it. Items 14 px in body color; the current
  one bold in heading color, without a coloured background; expand triangles filled;
  counts in secondary color.
- **Page header**: "Accounts" (24 px, weight 500) and the filter under it. The
  one-line description goes, as in the console's list pages.
- **Containers** (Favorites, Recently opened, All accounts): as in Shapes; titles
  20 px weight 500 with the counter; actions on the right.
- **Tables** (Recently opened): column headers in the column-header color, weight
  500, with 1 px vertical dividers between them, as in the console.

### How it is built

- `src/plugins/aws-theme.ts`: the light and dark values above (same color names, new
  values, plus what the new pieces need).
- `src/styles/cloudscape.css`: tokens, shapes, density and the new layout pieces.
  `src/plugins/vuetify.ts`: font imports and component defaults (button and field
  heights).
- Components: `AwsTopNav` (light, dividers, no menu button), a new toolbar component
  (toggle and breadcrumbs), `SideNavigation` (no strip), `OuTree` (header and items),
  `PageHeader` (no breadcrumbs, no description), `AwsBreadcrumbs` ("/" separators).
- Existing behavior tests keep passing; tests that pin colors, styles or the moved
  controls follow the new design.

## Verification

- Unit tests: the theme values and their contrast pairs (AA) in both modes; the
  stylesheet rules that carry the shapes; the toolbar toggle (labels, `aria-expanded`,
  focus) and breadcrumbs; the side panel without a strip.
- Browser check in fake mode, light and dark, at 1440 px and 1024 px, against the
  user's screenshots: every flow still works, focus is visible, nothing loads from the
  network.

## Calls made while writing (please check)

- Inter as the open stand-in for Ember Modern, with the console fonts named first.
- The side-panel header: session name above "Organization".
- The page description is dropped; the filter stays in the page header.
- Inline icon buttons stay plain; header icon buttons become bordered squares.
- Account colors (card stripe, avatar) stay, as before.

## Left to the builder

- Exact selectors and how each Vuetify component is overridden.
- Pixel-level tuning against the screenshots (paddings, divider heights).

## Found while building

- Fontsource's variable Inter registers as "Inter Variable": the stack names it before
  Inter.
- A closed Vuetify drawer stays in the page and is made inert: out of reach of the
  keyboard and screen readers, so "closed" means inert, not removed.
- Links are now body-colored, so every link is underlined at rest (role links and
  "Access keys" were not, and read as plain text).
- Vuetify's small icon buttons are 40 px, which kept rows at 41–48 px: inline icon buttons
  in rows are 32 px. Measured in the browser: top bar 44 px, toolbar 36 px, table header
  33 px, table row 37 px, two-line account row 45 px, fields and buttons 30 px.
- Flash messages take the alert style (tinted, 4 px bar) instead of solid fills.
- Escape does not close the side panel over the page on a narrow screen (Vuetify's
  drawer has no Escape handling); × and the scrim do. Unchanged from before.

