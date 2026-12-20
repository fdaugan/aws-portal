# AWS Service Icons on Account Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Account links show the official AWS icon of their service, read once from the user's own copy of AWS's icon package, picked in Settings.

**Architecture:** A domain module maps the app's 34 catalog services to AWS's icon file names, tells which service a link is, and reads the matching 16-pixel SVGs from the files of a picked folder. A Pinia store keeps the icons in `localStorage` under their own key and gives each link an image URL. Settings gets a "Service icons" section with a folder picker; `AccountLinks.vue` shows an `<img>` before each label. The server doesn't change.

**Tech Stack:** Vue 3, Vuetify, Pinia, TypeScript, Vitest with happy-dom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-service-icons-design.md`

## Global Constraints

- No AWS icon file in the repository, its tests, the project page's screenshots or the release archive. Tests use made-up SVGs.
- No network request. An icon is only ever shown as `<img src="data:image/svg+xml;charset=utf-8,…">`, never put into the DOM as markup (no `v-html`, no inline `<svg>`).
- Storage: `localStorage` key `aws-sessions:service-icons`, holding `{ "source": "<folder>", "icons": { "<service id>": "<svg text>" } }`, outside the settings: Export and Import don't touch it.
- A file is kept only if its name is one of the table's names (16-pixel SVGs, matched anywhere in the folder), its size is at most 32 KB (32768 bytes), and its text is an SVG document: optional BOM, optional `<?xml …?>`, optional comments, then `<svg` followed by a space or `>`.
- `shared/services.ts` and `python/aws_sessions/services.py` don't change (a Python test compares them entry by entry).
- Copy: section title "Service icons"; button "Choose the icon package folder"; status "<n> of <total> service icons, from <folder>"; button "Remove". The section acts right away, without Save.
- Work on `main`, no branch.

## Review Focus

- Picking a folder that holds none of the icons (Downloads itself, the wrong unzip): the icons loaded before stay, and an error notice says so. Tested in Task 2.
- Browser storage full or unavailable when saving: an error notice, the previous icons stay, the page keeps working. Tested in Task 1.
- A stored value that is unreadable or was edited by hand (not JSON, wrong types, unknown service ids, text that isn't an SVG): no crash; only the valid icons are used. Tested in Task 1.
- A link service with a query or hash right after its first part (`s3?bucket=logs`, `ec2#Instances`) or a leading slash: still matched to its service. Tested in Task 1.
- The same icon file twice in the folder (two packages unzipped side by side): the first one is kept, and the count is per service. Tested in Task 1.

## Before Task 1

The README rewrite is already in the working tree. Commit it alone, then the design and this plan:

```bash
git add README.md && git commit -m "docs: a more modern README"
git add docs/superpowers/specs/2026-12-20-service-icons-design.md docs/superpowers/plans/2026-12-20-service-icons.md
git commit -m "docs: design and plan of AWS service icons on links"
```

---

### Task 1: The icons model

**Files:**
- Create: `src/domain/service-icons.ts`, `src/stores/service-icons.ts`, `src/test-utils/icons.ts`
- Test: `src/domain/service-icons.test.ts`, `src/stores/service-icons.test.ts`

**Interfaces:**
- Consumes: `SERVICES`, `findService(id)`, `ServiceEntry` from `shared/services.ts`.
- Produces:
  - `src/domain/service-icons.ts`:
    - `SERVICE_ICON_FILES: Readonly<Record<string, string>>`: service id → file name.
    - `MAX_ICON_BYTES = 32768`
    - `isSvgDocument(text: string): boolean`
    - `serviceOfLink(service: string): ServiceEntry | undefined`
    - `interface LoadedIcons { source?: string; icons: Record<string, string> }`: service id → SVG text.
    - `readServiceIcons(files: Iterable<File>): Promise<LoadedIcons>`
  - `src/stores/service-icons.ts`:
    - `SERVICE_ICONS_KEY = 'aws-sessions:service-icons'`
    - `useServiceIconsStore()` with `source: string | undefined`, `icons: Record<string, string>`, `count: number`, `total: number` (`SERVICES.length`), `replace(loaded: LoadedIcons): void`, `remove(): void`, `urlFor(linkService: string): string | undefined`.
  - `src/test-utils/icons.ts`: `ICON_SVG` (a made-up SVG document with `<?xml …?>`) and `iconFile(path: string, text = ICON_SVG): File`, a `File` named after the path's last part, whose `webkitRelativePath` is `path` (set with `Object.defineProperty`).

The table, all checked against AWS's July 2026 package:

| id | file | id | file |
|---|---|---|---|
| apigateway | `Arch_Amazon-API-Gateway_16.svg` | iam | `Arch_AWS-Identity-and-Access-Management_16.svg` |
| athena | `Arch_Amazon-Athena_16.svg` | identitycenter | `Arch_AWS-IAM-Identity-Center_16.svg` |
| bedrock | `Arch_Amazon-Bedrock_16.svg` | kms | `Arch_AWS-Key-Management-Service_16.svg` |
| billing | `Arch-Category_Cloud-Financial-Management_16.svg` | lambda | `Arch_AWS-Lambda_16.svg` |
| cloudformation | `Arch_AWS-CloudFormation_16.svg` | organizations | `Arch_AWS-Organizations_16.svg` |
| cloudfront | `Arch_Amazon-CloudFront_16.svg` | rds | `Arch_Amazon-RDS_16.svg` |
| cloudtrail | `Arch_AWS-CloudTrail_16.svg` | route53 | `Arch_Amazon-Route-53_16.svg` |
| cloudwatch | `Arch_Amazon-CloudWatch_16.svg` | s3 | `Arch_Amazon-Simple-Storage-Service_16.svg` |
| codepipeline | `Arch_AWS-CodePipeline_16.svg` | secretsmanager | `Arch_AWS-Secrets-Manager_16.svg` |
| config | `Arch_AWS-Config_16.svg` | securityhub | `Arch_AWS-Security-Hub_16.svg` |
| costexplorer | `Arch_AWS-Cost-Explorer_16.svg` | sns | `Arch_Amazon-Simple-Notification-Service_16.svg` |
| dynamodb | `Arch_Amazon-DynamoDB_16.svg` | sqs | `Arch_Amazon-Simple-Queue-Service_16.svg` |
| ec2 | `Arch_Amazon-EC2_16.svg` | ssm | `Arch_AWS-Systems-Manager_16.svg` |
| ecr | `Arch_Amazon-Elastic-Container-Registry_16.svg` | stepfunctions | `Arch_AWS-Step-Functions_16.svg` |
| ecs | `Arch_Amazon-Elastic-Container-Service_16.svg` | vpc | `Arch_Amazon-Virtual-Private-Cloud_16.svg` |
| eks | `Arch_Amazon-Elastic-Kubernetes-Service_16.svg` | | |
| eventbridge | `Arch_Amazon-EventBridge_16.svg` | | |
| glue | `Arch_AWS-Glue_16.svg` | | |
| guardduty | `Arch_Amazon-GuardDuty_16.svg` | | |

- [ ] **Step 1: Write the failing tests**

`src/domain/service-icons.test.ts`:

```ts
it('names an icon for every service of the catalog, and only those', () => {
  expect(Object.keys(SERVICE_ICON_FILES).sort()).toEqual(SERVICES.map((s) => s.id).sort())
  for (const name of Object.values(SERVICE_ICON_FILES)) expect(name).toMatch(/^Arch(-Category)?_[A-Za-z0-9-]+_16\.svg$/)
  expect(SERVICE_ICON_FILES.s3).toBe('Arch_Amazon-Simple-Storage-Service_16.svg')
  expect(SERVICE_ICON_FILES.billing).toBe('Arch-Category_Cloud-Financial-Management_16.svg')
})

it('finds the service of a link by its id or the start of its console path', () => {
  const id = (service: string) => serviceOfLink(service)?.id
  expect(id('s3')).toBe('s3')
  expect(id('dynamodbv2/home#tables')).toBe('dynamodb')
  expect(id('cloudwatch/home?region=eu-west-1#logsV2:')).toBe('cloudwatch')
  expect(id('s3?bucket=logs')).toBe('s3')
  expect(id('ec2#Instances')).toBe('ec2')
  expect(id('/lambda/home')).toBe('lambda')
  expect(id('codesuite/codepipeline/pipelines/release/view')).toBe('codepipeline')
  expect(id('codesuite/codebuild/projects')).toBeUndefined()
  expect(id('sagemaker/home')).toBeUndefined()
  expect(id('')).toBeUndefined()
})

it('gives every service of the catalog its own console path start', () => {
  expect(SERVICES.map((s) => serviceOfLink(s.path)?.id)).toEqual(SERVICES.map((s) => s.id))
})

it('tells an SVG document from other text', () => {
  expect(isSvgDocument(ICON_SVG)).toBe(true)
  expect(isSvgDocument('<svg width="24" xmlns="http://www.w3.org/2000/svg"></svg>')).toBe(true)
  expect(isSvgDocument('\uFEFF<?xml version="1.0"?>\n<!-- AWS -->\n<svg>')).toBe(true)
  expect(isSvgDocument('<html><script>alert(1)</script></html>')).toBe(false)
  expect(isSvgDocument('<svgx>')).toBe(false)
})

it('reads the icons of the catalog from the package folder, wherever they are', async () => {
  const loaded = await readServiceIcons([
    iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg'),
    iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg'),
    iconFile('Icon-package_test/Category-Icons_test/Arch-Category_16/Arch-Category_Cloud-Financial-Management_16.svg'),
    iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/16/Arch_Amazon-FSx_16.svg'),
    iconFile('Icon-package_test/.DS_Store', 'not an icon'),
  ])
  expect(loaded).toEqual({ source: 'Icon-package_test', icons: { s3: ICON_SVG, billing: ICON_SVG } })
})

it('keeps the first of two files with the same name', async () => {
  const other = ICON_SVG.replace('<rect', '<circle')
  const loaded = await readServiceIcons([iconFile('a/Arch_AWS-Lambda_16.svg'), iconFile('a/b/Arch_AWS-Lambda_16.svg', other)])
  expect(loaded.icons).toEqual({ lambda: ICON_SVG })
})

it('skips files that are not SVG documents or are over 32 KB', async () => {
  const big = ICON_SVG.replace('</svg>', `<!--${'x'.repeat(MAX_ICON_BYTES)}--></svg>`)
  const loaded = await readServiceIcons([
    iconFile('p/Arch_AWS-Lambda_16.svg', '<html><script>alert(1)</script></html>'),
    iconFile('p/Arch_Amazon-EC2_16.svg', big),
    iconFile('p/Arch_Amazon-API-Gateway_16.svg', '<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg"></svg>'),
  ])
  expect(Object.keys(loaded.icons)).toEqual(['apigateway'])
})

it('finds no icon in a folder without the package', async () => {
  expect(await readServiceIcons([iconFile('Downloads/photo.png', 'x')])).toEqual({ source: 'Downloads', icons: {} })
})
```

`src/stores/service-icons.test.ts` (fresh `localStorage` and Pinia in `beforeEach`; `vi.restoreAllMocks()` in `afterEach`):

```ts
it('keeps the loaded icons across page loads', () => {
  useServiceIconsStore().replace({ source: 'Icon-package_test', icons: { s3: ICON_SVG } })
  expect(JSON.parse(localStorage.getItem(SERVICE_ICONS_KEY)!)).toEqual({ source: 'Icon-package_test', icons: { s3: ICON_SVG } })
  setActivePinia(createPinia())
  const again = useServiceIconsStore()
  expect([again.count, again.total, again.source]).toEqual([1, SERVICES.length, 'Icon-package_test'])
})

it("gives a link the icon of its service as an image URL", () => {
  const store = useServiceIconsStore()
  store.replace({ source: 'p', icons: { dynamodb: ICON_SVG } })
  expect(store.urlFor('dynamodbv2/home#tables')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
  expect(store.urlFor('s3')).toBeUndefined()
  expect(store.urlFor('sagemaker/home')).toBeUndefined()
})

it('removes the icons from the page and the browser', () => {
  const store = useServiceIconsStore()
  store.replace({ source: 'p', icons: { s3: ICON_SVG } })
  store.remove()
  expect([store.count, store.source]).toEqual([0, undefined])
  expect(localStorage.getItem(SERVICE_ICONS_KEY)).toBeNull()
})

it('uses only the valid icons of a stored value', () => {
  const cases: [string, number][] = [
    ['not json', 0],
    ['[]', 0],
    [JSON.stringify({ source: 'p', icons: { s3: 42, ec2: ICON_SVG, unknown: ICON_SVG, lambda: '<html></html>' } }), 1],
  ]
  for (const [stored, count] of cases) {
    localStorage.setItem(SERVICE_ICONS_KEY, stored)
    setActivePinia(createPinia())
    expect(useServiceIconsStore().count).toBe(count)
  }
})

it('says so, and keeps the icons it had, when the browser cannot store them', () => {
  const store = useServiceIconsStore()
  store.replace({ source: 'a', icons: { s3: ICON_SVG } })
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  expect(() => store.replace({ source: 'b', icons: { ec2: ICON_SVG } })).toThrow(
    'The service icons could not be kept: the browser storage is full or unavailable.',
  )
  expect([store.source, store.count, store.urlFor('s3') !== undefined]).toEqual(['a', 1, true])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/domain/service-icons.test.ts src/stores/service-icons.test.ts`
Expected: FAIL, the modules don't exist.

- [ ] **Step 3: Write `src/test-utils/icons.ts`, then `src/domain/service-icons.ts`**

- `serviceOfLink`: `findService(service)` first. Otherwise take the text before the first `?` or `#`, drop leading slashes, and split it on `/`. The path start is the first part, or the first two parts when the first is `codesuite`. Return the catalog entry whose own `path` has the same start. Empty text: `undefined`.
- `readServiceIcons`: build a reverse map from file name to service id. For each file whose `name` is in it and whose service has no icon yet, check `file.size <= MAX_ICON_BYTES`, read `file.text()` and keep it if `isSvgDocument`. `source` is the first part of the first file's `webkitRelativePath`, or `undefined` when that is empty.

- [ ] **Step 4: Write `src/stores/service-icons.ts`**

A setup store like `src/stores/view.ts`. On creation it reads the key and keeps only entries whose id is in `SERVICE_ICON_FILES` and whose value is a string passing `isSvgDocument`; anything unreadable means no icons. `replace` writes the storage first, then the state; if the write throws, it throws `Error('The service icons could not be kept: the browser storage is full or unavailable.')`, and the state stays as it was. `remove` clears both, ignoring storage errors. `urlFor` returns `data:image/svg+xml;charset=utf-8,` + `encodeURIComponent(svg)` for the icon of `serviceOfLink(linkService)`.

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/domain/service-icons.test.ts src/stores/service-icons.test.ts && npm run -s typecheck`
Expected: PASS, and no type error.

- [ ] **Step 6: Commit**

```bash
git add src/domain/service-icons.ts src/domain/service-icons.test.ts src/stores/service-icons.ts src/stores/service-icons.test.ts src/test-utils/icons.ts
git commit -m "feat: read AWS service icons from the icon package, kept in the browser"
```

### Task 2: Service icons in Settings and on links

**Files:**
- Modify: `src/components/SettingsDialog.vue` (a section after "Visual mode"), `src/components/AccountLinks.vue`, `src/styles/cloudscape.css` (by `.account-links`), `README.md`
- Test: `src/components/SettingsDialog.test.ts`, `src/components/Links.test.ts`, `e2e/portal.spec.ts`

**Interfaces:**
- Consumes: from Task 1, `useServiceIconsStore()`, `readServiceIcons(files)`, `SERVICE_ICONS_KEY`, `ICON_SVG`, `iconFile(path, text?)`; `useNotify().notify(text, type)`.
- Produces: nothing later tasks use.

- [ ] **Step 1: Write the failing tests**

`src/components/SettingsDialog.test.ts`:
- In the existing test "shows the imported values after an import…", the file input becomes `input[type="file"][accept*="json"]`, since the dialog now has two file inputs.
- New tests. Two new helpers: `sectionText(title)`, the `textContent` of the `.aws-section` whose `h3` is `title`, and `button(text)`, the first `button` whose trimmed text is `text` (as in `Links.test.ts`):

```ts
it('loads service icons from a chosen folder, right away, then removes them', async () => {
  const { unmount } = mount(SettingsDialog, { modelValue: true })
  await settle()
  const input = document.querySelector<HTMLInputElement>('input[type="file"][webkitdirectory]')!
  Object.defineProperty(input, 'files', { value: [iconFile('Icon-package_test/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg')] })
  input.dispatchEvent(new Event('change'))
  await new Promise((r) => setTimeout(r, 20))
  await settle()
  const icons = useServiceIconsStore()
  expect(icons.count).toBe(1)
  expect(sectionText('Service icons')).toContain(`1 of ${SERVICES.length} service icons, from Icon-package_test`)
  expect(sectionText('Service icons')).toContain('right away')
  button('Remove').click()
  await settle()
  expect(icons.count).toBe(0)
  expect(localStorage.getItem(SERVICE_ICONS_KEY)).toBeNull()
  unmount()
})

it('keeps the loaded icons when the chosen folder has none of them', async () => {
  const { unmount } = mount(SettingsDialog, { modelValue: true })
  await settle()
  const icons = useServiceIconsStore()
  icons.replace({ source: 'Icon-package_test', icons: { s3: ICON_SVG } })
  const input = document.querySelector<HTMLInputElement>('input[type="file"][webkitdirectory]')!
  Object.defineProperty(input, 'files', { value: [iconFile('Downloads/photo.png', 'x')] })
  input.dispatchEvent(new Event('change'))
  await new Promise((r) => setTimeout(r, 20))
  await settle()
  expect([icons.count, icons.source]).toEqual([1, 'Icon-package_test'])
  expect(useNotify().notices.value[0]).toMatchObject({ type: 'error', text: expect.stringContaining('No AWS service icons in Downloads') })
  unmount()
})
```

`src/components/Links.test.ts`:

```ts
it('show the icon of their service once service icons are loaded', async () => {
  const { el, unmount } = mount(AccountList)
  const { settings } = twoSessions()
  settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS, { label: 'Models', service: 'sagemaker/home' }] })
  await settle()
  expect(el.querySelector('.account-row__link img')).toBeNull()
  useServiceIconsStore().replace({ source: 'p', icons: { cloudwatch: ICON_SVG } })
  await settle()
  const [logs, models] = el.querySelectorAll<HTMLElement>('.account-row .account-row__link')
  const img = logs!.querySelector('img')!
  expect(img.getAttribute('src')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
  expect(img.getAttribute('alt')).toBe('')
  expect(logs!.textContent?.trim()).toBe('Logs')
  expect(models!.querySelector('img')).toBeNull()
  unmount()
})

it('show the icon of their service on the favorite card', async () => {
  const { el, unmount } = mount(FavoritesBar)
  const { settings } = twoSessions()
  settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS], favorite: true })
  useServiceIconsStore().replace({ source: 'p', icons: { cloudwatch: ICON_SVG } })
  await settle()
  expect(el.querySelector('.favorite .account-row__link img')).not.toBeNull()
  unmount()
})
```

`e2e/portal.spec.ts`: "loads service icons from a folder, then shows them on links". Write one made-up SVG at `testInfo.outputPath('Icon-package_e2e')/Arch_Management-Tools/16/Arch_Amazon-CloudWatch_16.svg` (`mkdirSync` with `recursive`, then `writeFileSync`). Open Settings as the test "applies settings on Save only" does, then `page.locator('input[webkitdirectory]').setInputFiles(<that folder>)`. Expect the text `/1 of \d+ service icons, from Icon-package_e2e/` and close Settings. Add the Logs link to shop-dev as the test "saves a console URL as a link, then opens it" does, and expect its `img` to have a `src` starting with `data:image/svg+xml`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/SettingsDialog.test.ts src/components/Links.test.ts`
Expected: FAIL. The new tests find no folder input and no `img`; the existing tests pass.

- [ ] **Step 3: Add the "Service icons" section to `SettingsDialog.vue`, after "Visual mode"**

- Text: "Show the AWS icon of each link's service. The icons are AWS's and don't come with this app: download the icon package from <a href="https://aws.amazon.com/architecture/icons/" target="_blank" rel="noopener noreferrer">AWS Architecture Icons</a>, unzip it, then choose its folder. This acts right away."
- When `count > 0`, the status: "<count> of <total> service icons, from <source ?? 'the chosen folder'>".
- Buttons: "Choose the icon package folder" (`prepend-icon="folder"`), which clicks a hidden `<input type="file" webkitdirectory multiple>`, and "Remove", shown when `count > 0`. If vue-tsc rejects the `webkitdirectory` attribute, pass it through `v-bind="{ webkitdirectory: '' }"`.
- On `change`:
  - With no icon found, notify, as an error, `No AWS service icons in ${source ?? 'this folder'}. Choose the folder of AWS's icon package, unzipped.` and change nothing.
  - Otherwise `replace`, then notify, as a success, `${n} of ${total} service icons loaded`.
  - An error thrown by `replace` becomes an error notice with its message.
  - Reset the input's value in every case.

- [ ] **Step 4: Show the icons in `AccountLinks.vue`**

Before `{{ link.label }}`, add `<img v-if="icons.urlFor(link.service)" :src="icons.urlFor(link.service)" alt="" width="16" height="16" class="account-links__icon" />`. Add a `.account-links__icon` rule next to `.account-links`: no shrink, a small end margin, aligned with the label's text.

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/components/SettingsDialog.test.ts src/components/Links.test.ts && npm run -s typecheck && npm test`
Expected: PASS, and no type error.

Run: `npm run test:e2e`
Expected: every test passes, the new one included.

- [ ] **Step 6: README**

- **"And also":** add "The official AWS icon of each link's service, from AWS's icon package, which you download yourself (Settings → Service icons)."
- **"Opening the console":** after **Links**, add a **Service icons** item. It covers:
  - the download page (https://aws.amazon.com/architecture/icons/), unzipping, and Settings → Service icons → **Choose the icon package folder**;
  - the browser may ask to "upload" the files, but they stay on the machine and the page only reads them;
  - the app keeps the 16-pixel icon of each service in its list, in this browser and outside the settings, so Export doesn't include them;
  - the folder can be deleted afterwards, and **Remove** takes the icons out;
  - links to other services keep their look.
- **"Where your data lives":** in the `localStorage` item, add that loaded service icons are under their own key, `aws-sessions:service-icons`.

- [ ] **Step 7: Commit**

```bash
git add src/components/SettingsDialog.vue src/components/SettingsDialog.test.ts src/components/AccountLinks.vue src/components/Links.test.ts src/styles/cloudscape.css e2e/portal.spec.ts README.md
git commit -m "feat: AWS service icons on account links, loaded in Settings"
```
