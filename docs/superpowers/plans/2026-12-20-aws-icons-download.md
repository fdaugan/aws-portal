# AWS Icons: Download from AWS, and AWS Icons for Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One click in Settings downloads AWS's icon package through the local server, the page keeps all its 16-pixel service and category icons, and an account's icon can be one of them.

**Architecture:**
- **Server:** a new module `aws_icons.py` finds the package link on AWS's icons page, downloads the zip with a size cap through a fetcher built on the CLI's certificate bundle, and returns the kept SVGs. `POST /api/aws-icons` exposes it, and the fake gateway answers made-up icons.
- **Page:** the icons store switches to icons keyed by file name (format 2, reading format 1), and Settings gets the Download button.
- **Account icons:** `AccountAvatar` shows `aws:<file name>` icons, and `IconPicker` gets AWS and Material tabs.

**Tech Stack:** Python 3.10+ standard library (urllib, zipfile, http.server for tests), Vue 3, Vuetify, Pinia, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-aws-icons-download-design.md` (extends `docs/superpowers/specs/2026-12-20-service-icons-design.md`)

## Global Constraints

- No AWS icon file in the repository or its tests; tests use made-up SVGs, zips and pages.
- The page requests nothing but the local server; icons are only shown as `<img src="data:image/svg+xml;charset=utf-8,…">`.
- Download source: `https://aws.amazon.com/architecture/icons/`; the package must be at `https://d1.awsstatic.com/…/architecture-icon-release/Icon-package_….zip`. No other host is accepted.
- Limits: package at most 50 MB (52428800 bytes); each icon at most 32 KB (32768 bytes), checked from the zip's directory before reading.
- Kept file names: `Arch_<name>_16.svg` and `Arch-Category_<name>_16.svg` (`^Arch(-Category)?_[A-Za-z0-9-]+_16\.svg$`), UTF-8, an SVG document (optional BOM, `<?xml …?>`, comments whose text can't cross `-->`, then `<svg` + space or `>`). The first of two with the same name wins.
- Storage key `aws-sessions:service-icons`, format 2: `{ "version": 2, "source": …, "icons": { "<file name>": "<svg>" } }`; format 1 (by service id) is still read.
- Account icon value: `aws:<file name>`.
- Copy:
  - Buttons: "Download from AWS", "Choose a folder", "Remove".
  - Status: "<n> AWS icon(s) (<m> of <34> services), from <source>".
  - Notices: "<n> AWS icons downloaded", "<n> AWS icons loaded", and on failure the server's message.
  - Picker tabs: "AWS", "Material".
- `shared/services.ts` and `python/aws_sessions/services.py` don't change.
- Work on `main`, no branch.

## Review Focus

- AWS's page changes (no package link), or a network blocks AWS's site. The user expects a clear error saying which, and keeps the icons they had. Tested in Tasks 1 and 2.
- A huge or hostile download: a body over 50 MB, zip entries declaring huge sizes, macOS `__MACOSX/._…` entries, an SVG with many comments. Each is refused or skipped without exhausting memory or time. Tested in Task 1.
- Icons loaded with the version released today (format 1). The user expects them still shown after the upgrade. Tested in Task 2.
- An account whose AWS icon isn't in this browser (after Remove, or a backup imported elsewhere). The user expects the initials, not a broken image. Tested in Task 3.
- Browser storage too full for about 0.9 MB of icons. The user expects an error notice, the previous icons kept, and the page still working. Tested in Task 2.

## Before Task 1

```bash
git add docs/superpowers/specs/2026-12-20-aws-icons-download-design.md docs/superpowers/plans/2026-12-20-aws-icons-download.md
git commit -m "docs: design and plan of downloading AWS icons, and AWS icons for accounts"
```

---

### Task 1: The server downloads AWS's icon package

**Files:**
- Create: `python/aws_sessions/aws_icons.py`, `python/tests/test_aws_icons.py`
- Modify: `python/aws_sessions/gateway.py` (`GatewayDeps.fetch`, `_https_fetcher`, `RealGateway.aws_icons`), `python/aws_sessions/fake_gateway.py` (`FakeGateway.aws_icons`), `python/aws_sessions/app.py` (route), `python/tests/test_app.py` (`StubGateway.aws_icons`, route test)

**Interfaces:**
- Produces:
  - `aws_icons.py`:
    - `ICONS_PAGE = "https://aws.amazon.com/architecture/icons/"`, `MAX_PACKAGE_BYTES = 52428800`, `MAX_ICON_BYTES = 32768`
    - `class TooLarge(Exception)`
    - `Fetch = Callable[[str, int], tuple[int, bytes]]`: (url, max bytes) → (HTTP status, body). It raises `TooLarge` past the limit and lets `OSError` (URLError, timeouts) through.
    - `is_svg_document(text: str) -> bool`
    - `find_package_url(page: str) -> str | None`
    - `read_icons(package: bytes) -> dict[str, str]`: file name → SVG text.
    - `download_aws_icons(fetch: Fetch) -> dict`: `{"source": str, "icons": dict[str, str]}`, or `AppError("AWS_ERROR", <message>)`.
  - `gateway._https_fetcher(cafile: str | None) -> Fetch`, `GatewayDeps.fetch: Fetch`, `RealGateway.aws_icons() -> dict`
  - `FakeGateway.aws_icons() -> dict`: source `"Icon-package_fake"`, made-up SVGs for `Arch_Amazon-Simple-Storage-Service_16.svg`, `Arch_Amazon-CloudWatch_16.svg`, `Arch_Amazon-DynamoDB_16.svg`, `Arch_AWS-Lambda_16.svg` and `Arch-Category_Storage_16.svg`.
  - Route `POST /api/aws-icons` (body `{}`), answering 200 with the gateway's dict.

Error messages, exactly:

| When | Message |
|---|---|
| `OSError` from fetch | `AWS's icons site could not be reached ({reason})` |
| page status ≠ 200 | `AWS's icons page answered HTTP {status}` |
| no link | `No icon package link on AWS's icons page (https://aws.amazon.com/architecture/icons/)` |
| package status ≠ 200 | `The icon package download answered HTTP {status}` |
| `TooLarge` | `The icon package is larger than 50 MB` |
| not a zip | `The icon package is not a zip file` |
| no kept icon | `The icon package holds no 16-pixel service or category icon` |

- [ ] **Step 1: Write the failing tests** in `python/tests/test_aws_icons.py`. Zips are built in memory with `zipfile`, and `SVG` is a made-up SVG document.

```python
PACKAGE = "https://d1.awsstatic.com/onedam/x/architecture-icon-release/Icon-package_07312026.abc123.zip"

def test_finds_the_icon_package_link_and_no_other(self):
    page = f'<a href="https://d1.awsstatic.com/onedam/x/architecture-icon-release/Microsoft-PPTx-toolkits_07312026.f.zip">PPTx</a><a href="{PACKAGE}">Icons</a>'
    self.assertEqual(find_package_url(page), PACKAGE)
    self.assertIsNone(find_package_url('<a href="https://example.com/architecture-icon-release/Icon-package_1.zip">'))
    self.assertIsNone(find_package_url('<a href="https://d1.awsstatic.com.evil.example/architecture-icon-release/Icon-package_1.zip">'))

def test_keeps_the_16_pixel_service_and_category_icons_only(self):
    package = zip_of({
        "Icon-package/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg": SVG,
        "Icon-package/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg": SVG,
        "Icon-package/Arch-Category_16/Arch-Category_Storage_16.svg": SVG,
        "Icon-package/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.png": "png",
        "__MACOSX/Icon-package/Arch_Storage/16/._Arch_AWS-Lambda_16.svg": SVG,
        "Icon-package/Arch_Compute/16/Arch_Amazon-EC2_16.svg": "<html></html>",
        "Icon-package/Arch_Compute/16/Arch_AWS-Lambda_16.svg": SVG.replace("</svg>", "<!--" + "x" * 32768 + "--></svg>"),
        "Icon-package/Arch_Analytics/16/Arch_AWS-Glue_16.svg": b"\xff\xfe<svg>",
        "Icon-package/Arch_Management/16/Arch_Amazon-CloudWatch_16.svg": "<!--a-->" * 40 + "<x>",
        "Icon-package/copy/Arch_Amazon-Simple-Storage-Service_16.svg": SVG.replace("<rect", "<circle"),
    })
    self.assertEqual(read_icons(package), {"Arch_Amazon-Simple-Storage-Service_16.svg": SVG, "Arch-Category_Storage_16.svg": SVG})

def test_downloads_the_package_named_on_the_page(self):
    fetch = FakeFetch({ICONS_PAGE: (200, f'<a href="{PACKAGE}">'.encode()), PACKAGE: (200, zip_of({"p/Arch_AWS-Lambda_16.svg": SVG}))})
    self.assertEqual(download_aws_icons(fetch), {"source": "Icon-package_07312026.abc123", "icons": {"Arch_AWS-Lambda_16.svg": SVG}})
    self.assertEqual(fetch.limits, {ICONS_PAGE: MAX_PACKAGE_BYTES, PACKAGE: MAX_PACKAGE_BYTES})

def test_says_why_a_download_failed(self):
    # One case per row of the table above; each raises AppError with code AWS_ERROR and exactly that message.
    ...
```

`FakeFetch(responses)` is a test class: called with `(url, max_bytes)`, it records `limits[url] = max_bytes` and returns `responses[url]`, or raises the value when it is an exception (`OSError("blocked")`, `TooLarge()`). The failure test lists the seven rows, each as a `subTest`.

- **Gateway** (also in `test_aws_icons.py`): `_https_fetcher(None)`, run against a `http.server` serving 2048 bytes on `127.0.0.1` in a thread. With a limit of 4096 it returns `(200, <the 2048 bytes>)`; with 1024 it raises `TooLarge`.
- **`test_app.py`:** `StubGateway.aws_icons` records the call and returns `{"source": "s", "icons": {}}`. The test `test_downloads_the_aws_icons_through_the_gateway` posts `{}` to `/api/aws-icons` and expects 200 with that dict.
- **`FakeGateway.aws_icons()`:** every name passes the kept-name pattern, every value passes `is_svg_document`, and the source is `Icon-package_fake`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd python && python3 -B -m unittest discover -s tests`
Expected: errors, because `aws_icons` doesn't exist; the other tests pass.

- [ ] **Step 3: Write `aws_icons.py`**

- `find_package_url`: the first match of `https://d1\.awsstatic\.com/[A-Za-z0-9/._-]*architecture-icon-release/Icon-package_[A-Za-z0-9._-]+\.zip`.
- `read_icons`: `zipfile.BadZipFile` → the "not a zip" error. For each `ZipInfo`, use its base name (after the last `/`). Skip it if the name doesn't match, if it's already kept, if `file_size > MAX_ICON_BYTES`, if it isn't UTF-8, or if it isn't an SVG document.
- `download_aws_icons` follows the error table in order. The source is the package URL's last part without `.zip`.

- [ ] **Step 4: Wire it in**

- `_https_fetcher` is built on the same SSL context as `_https_opener`, with timeout 60. It reads `res.read(max_bytes + 1)` and raises `TooLarge` past the limit; an `HTTPError` returns `(e.code, b"")`.
- Add `GatewayDeps.fetch`, defaulting to a fetcher that raises `OSError("no network in this build")` so existing test deps keep working, and set it in the real deps.
- `RealGateway.aws_icons` returns `download_aws_icons(self.deps.fetch)`.
- Add `FakeGateway.aws_icons` and the route in `App.routes`.

- [ ] **Step 5: Run the tests to see them pass**

Run: `cd python && python3 -B -m unittest discover -s tests && ruff check python`
Expected: OK, all tests including the new ones; ruff clean.

- [ ] **Step 6: Commit**

```bash
git add python/aws_sessions/aws_icons.py python/aws_sessions/gateway.py python/aws_sessions/fake_gateway.py python/aws_sessions/app.py python/tests/test_aws_icons.py python/tests/test_app.py
git commit -m "feat: the server downloads AWS's icon package and keeps its 16-pixel icons"
```

### Task 2: All AWS icons in the browser, and Download from AWS in Settings

**Files:**
- Modify: `shared/api-types.ts` (`AwsIconPackage`), `src/api/client.ts` (`awsIcons`), `src/domain/service-icons.ts`, `src/stores/service-icons.ts`, `src/components/SettingsDialog.vue`
- Test: `src/api/client.test.ts`, `src/domain/service-icons.test.ts`, `src/stores/service-icons.test.ts`, `src/components/SettingsDialog.test.ts`, `e2e/portal.spec.ts`

**Interfaces:**
- Consumes: `POST /api/aws-icons` (Task 1).
- Produces:
  - `shared/api-types.ts`: `interface AwsIconPackage { source: string; icons: Record<string, string> }`
  - `Api.awsIcons(): Promise<AwsIconPackage>`, which POSTs `{}` to `/api/aws-icons`.
  - `src/domain/service-icons.ts`:
    - `isAwsIconFile(name: string): boolean`
    - `awsIconLabel(fileName: string): string`
    - `readAwsIcons(files: Iterable<File>): Promise<LoadedIcons>`. It replaces `readServiceIcons`; `icons` is now keyed by file name.
    - Unchanged: `SERVICE_ICON_FILES`, `serviceOfLink`, `isSvgDocument`, `MAX_ICON_BYTES`, `LoadedIcons`.
  - `useServiceIconsStore()`:
    - State and counts: `source`, `icons` (by file name), `count`, `serviceCount` (catalog services with their icon), `serviceTotal` (`SERVICES.length`, replacing `total`).
    - `names: string[]`: file names sorted by `awsIconLabel`.
    - Methods: `urlOf(fileName: string): string | undefined`, `urlFor(linkService: string)`, `replace(loaded)`, `remove()`.

- [ ] **Step 1: Write the failing tests**

- **`client.test.ts`:** `awsIcons()` POSTs `{}` to `/api/aws-icons` with the access key, and returns the parsed body. Follow how `profiles()` is tested.
- **`service-icons.test.ts` (domain):**
  - `isAwsIconFile` accepts `Arch_Amazon-FSx_16.svg` and `Arch-Category_Storage_16.svg`. It rejects `Arch_Amazon-FSx_32.svg`, `._Arch_Amazon-FSx_16.svg` and `Arch_Amazon-FSx_16.png`.
  - `awsIconLabel('Arch_Amazon-Simple-Storage-Service_16.svg')` is `'Amazon Simple Storage Service'`. `awsIconLabel('Arch-Category_Cloud-Financial-Management_16.svg')` is `'Cloud Financial Management (category)'`.
  - The test "reads the icons of the catalog from the package folder…" becomes "reads every AWS icon from the package folder, wherever it is". It expects the S3, category and FSx files keyed by file name: `{ 'Arch_Amazon-Simple-Storage-Service_16.svg': ICON_SVG, 'Arch-Category_Cloud-Financial-Management_16.svg': ICON_SVG, 'Arch_Amazon-FSx_16.svg': ICON_SVG }`.
  - The duplicate, oversize and no-package tests now use file-name keys.
- **`service-icons.test.ts` (store):**
  - Existing tests switch to file-name keys, and the stored JSON now has `version: 2`.
  - New: "still shows icons stored by the previous version". Store `{"source":"p","icons":{"s3":ICON_SVG}}` without a version. Expect `icons` to be `{ 'Arch_Amazon-Simple-Storage-Service_16.svg': ICON_SVG }`, `serviceCount` 1, and `urlFor('s3')` defined.
  - New: "lists the icons by name for the picker". Load S3 and `Arch-Category_Storage_16.svg`. Expect `names` to be `['Arch_Amazon-Simple-Storage-Service_16.svg', 'Arch-Category_Storage_16.svg']` (sorted by label: "Amazon…" before "Storage…"), and `urlOf` to give the data URL.
- **`SettingsDialog.test.ts`:** mock `../api/client.ts` as `CliProfiles.test.ts` does, with `awsIcons: vi.fn()`.
  - "downloads the AWS icons with one click": `awsIcons` resolves `{ source: 'Icon-package_test', icons: { S3 file: ICON_SVG, 'Arch_Amazon-FSx_16.svg': ICON_SVG } }`. Click "Download from AWS", then expect:
    - `count` is 2;
    - the section contains `2 AWS icons (1 of ${SERVICES.length} services), from Icon-package_test`;
    - the first notice is `{ type: 'success', text: '2 AWS icons downloaded' }`.
  - "says why a download failed, and keeps the icons it had": first load S3 through `replace`. `awsIcons` rejects `new ApiError(502, 'AWS_ERROR', "AWS's icons page answered HTTP 500")`. Expect `count` still 1, and an error notice with that text.
  - "says so when the browser cannot keep the downloaded icons": `vi.spyOn(localStorage, 'setItem')` throws. Expect an error notice containing "browser storage is full", and `count` unchanged.
  - The existing folder tests now expect `1 AWS icon (1 of ${SERVICES.length} services), from Icon-package_test`, and the no-icon notice `No AWS icons in Downloads`.
- **`e2e/portal.spec.ts`:** "downloads the AWS icons, then shows them on links" (fake mode). In Settings, click "Download from AWS", then expect `/\d+ AWS icons \(\d+ of \d+ services\), from Icon-package_fake/`. Close Settings, add the Logs link to shop-dev as the existing link test does, and expect its `img`. The folder e2e test expects `/1 AWS icon \(1 of \d+ services\), from Icon-package_e2e/`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/api/client.test.ts src/domain/service-icons.test.ts src/stores/service-icons.test.ts src/components/SettingsDialog.test.ts`
Expected: the new and changed tests fail (no `awsIcons`, `readAwsIcons`, `names`, `serviceCount`, Download button); the others pass.

- [ ] **Step 3: Implement**

- **Domain:** `readAwsIcons` keeps every `isAwsIconFile` name, by file name. `awsIconLabel` drops `Arch_` or `Arch-Category_` and `_16.svg`, turns dashes into spaces, and appends ` (category)` to category icons.
- **Store:**
  - Format 2 as in Global Constraints. Reading format 1 maps each service id through `SERVICE_ICON_FILES`; entries that aren't `isAwsIconFile` or aren't SVG documents are dropped.
  - `serviceCount` counts the `SERVICE_ICON_FILES` values present.
  - `urlFor` goes through `SERVICE_ICON_FILES[service.id]`; data URLs are computed on demand, per file name.
- **Settings:**
  - The section's text says the icons are AWS's and come from AWS's site (with the existing link), downloaded with one click by the local server, or read from a folder of the unzipped package. This acts right away.
  - Buttons: "Download from AWS" (flat, primary color, `:loading` while running), "Choose a folder" (folder input as today), and "Remove" when `count > 0`.
  - The status line reads `${count} AWS icon${count === 1 ? '' : 's'} (${serviceCount} of ${serviceTotal} services), from ${source ?? 'the chosen folder'}`.
  - Download: `api.awsIcons()`, then `replace`, then notify. Any error becomes an error notice with its message.

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/api/client.test.ts src/domain/service-icons.test.ts src/stores/service-icons.test.ts src/components/SettingsDialog.test.ts src/components/Links.test.ts && npm run -s typecheck && npm test && npm run test:e2e`
Expected: PASS everywhere.

- [ ] **Step 5: Commit**

```bash
git add shared/api-types.ts src/api/client.ts src/api/client.test.ts src/domain/service-icons.ts src/domain/service-icons.test.ts src/stores/service-icons.ts src/stores/service-icons.test.ts src/components/SettingsDialog.vue src/components/SettingsDialog.test.ts e2e/portal.spec.ts
git commit -m "feat: download AWS's icons with one click in Settings, keeping all of them"
```

### Task 3: AWS icons for accounts

**Files:**
- Modify: `src/components/AccountAvatar.vue`, `src/components/IconPicker.vue`, `src/styles/cloudscape.css`, `README.md`
- Create: `src/components/AccountAvatar.test.ts`, `src/components/IconPicker.test.ts`
- Test: `e2e/portal.spec.ts`

**Interfaces:**
- Consumes: from Task 2, `useServiceIconsStore()` (`names`, `urlOf`, `count`) and `awsIconLabel`.
- Produces: account icon values `aws:<file name>`.

- [ ] **Step 1: Write the failing tests**

- **`AccountAvatar.test.ts`:**
  - "fills the avatar with the AWS icon chosen for the account": load S3, then mount with `prefs: { icon: 'aws:Arch_Amazon-Simple-Storage-Service_16.svg', color: 'green' }` and `name: 'shop-prod'`. Expect an `img` whose `src` is the S3 data URL and `alt` is `''`, and no `SP` text.
  - "shows the initials when that AWS icon isn't in this browser": no icons loaded; same prefs. Expect no `img` and the text `SP`.
  - "still shows a Material icon": `icon: 'mdi-cart'`. Expect an `.mdi-cart` element.
- **`IconPicker.test.ts`:** mock `../domain/icons.ts`'s `loadIconNames` to resolve `['cart', 'database']`. Buttons are found by `title`.
  - "offers the loaded AWS icons first, searchable by name, and picks one": load S3 and `Arch-Category_Storage_16.svg`, mount with an `onUpdate:modelValue` spy, and click "Choose icon". Expect:
    - the "AWS" tab pressed, with buttons titled `Amazon Simple Storage Service` and `Storage (category)`;
    - after typing `simple` in the search, only the first;
    - a click on it emits `aws:Arch_Amazon-Simple-Storage-Service_16.svg`.
  - "opens on the Material icons when no AWS icon is loaded, and says where to get them": "Material" is pressed and a click on `cart` emits `mdi-cart`. After clicking "AWS", the dialog text contains `Settings → Service icons`.
  - "shows the chosen AWS icon in its preview": with `modelValue` set to the S3 value, the preview avatar has the S3 `img`.
- **`e2e/portal.spec.ts`:** "gives an account an AWS icon". Click "Download from AWS" in Settings and close it. Edit shop-dev, click "Choose icon", search `simple storage`, click the S3 icon, then Save. Expect the shop-dev row's avatar `img` to have a `src` starting with `data:image/svg+xml`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/AccountAvatar.test.ts src/components/IconPicker.test.ts`
Expected: the AWS cases fail; "still shows a Material icon" passes.

- [ ] **Step 3: Implement**

- **`AccountAvatar`:** for an `aws:` value whose icon `urlOf` finds, render an `img` filling the avatar (`width` and `height` equal to `size`), with no avatar color behind it. For an `aws:` value without its icon, show the initials. `mdi-` values are unchanged.
- **`IconPicker`:**
  - A `v-btn-toggle` with "AWS" and "Material" (`aria-pressed` as in Settings' visual mode). It opens on AWS when `count > 0`, else on Material. The search field is shared, and its placeholder follows the tab.
  - The AWS grid is a virtual scroll of rows of 8 `img` buttons (`title` = `awsIconLabel`), filtered on the label in lower case. Without icons it shows: "No AWS icon in this browser yet: download them in Settings → Service icons."
  - The preview avatar shows the `aws:` icon as an `img`, or `mdi-image-off-outline` when it isn't loaded.
- **CSS:** a rule for the avatar's AWS image (the image fills the avatar, with the avatar's radius).
- **README:**
  - **"And also":** the item becomes: "The official AWS icons, downloaded from AWS with one click (Settings → Service icons): on each link's service, and to pick as an account's icon."
  - **Service icons Guide entry:** **Download from AWS**, with the local server fetching the current package from AWS's site, about 14 MB, and keeping 16-pixel service and category icons (about 0.9 MB in this browser). **Choose a folder** as the way for networks that block AWS's site.
  - **Accounts:** in **Finding an account** or **Settings, look and messages**, an item on the **AWS** tab of Choose icon.
  - **"Where your data lives":** the key's size, about 0.9 MB.
  - **Security model:** the server's only request outside AWS's APIs and sign-in is this one, to aws.amazon.com and d1.awsstatic.com, and only on that click.

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/components/AccountAvatar.test.ts src/components/IconPicker.test.ts && npm run -s typecheck && npm test && npm run test:e2e`
Expected: PASS everywhere.

- [ ] **Step 5: Commit**

```bash
git add src/components/AccountAvatar.vue src/components/AccountAvatar.test.ts src/components/IconPicker.vue src/components/IconPicker.test.ts src/styles/cloudscape.css e2e/portal.spec.ts README.md
git commit -m "feat: AWS icons for accounts, in the icon picker"
```

## After Task 3

One real download from AWS's public site, through the server's own code but without the app: fake mode never reaches the network, and real mode would read the user's SSO sessions. From `python/`, call `download_aws_icons(_https_fetcher(<the CLI's CA bundle, or None>))`. Use the AWS CLI's Python if the system one lacks certificates. Expect about 331 icons and source `Icon-package_07312026.…`, and check that the 34 file names of `SERVICE_ICON_FILES` are all among them. Print only the counts and the source.
