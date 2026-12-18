/**
 * Records the screens of the project page's tour (site/): the app on the server's fake data, at 1280×800 and twice the
 * pixel density, with the boxes of what the tour zooms on. Writes site/assets/shots/*.webp (or .png without cwebp)
 * and site/assets/shots.js. Nothing of the user's: fake sessions, a scratch secret and config, no request leaves
 * 127.0.0.1.
 *
 * Usage: npm run site:capture (which builds the web app first).
 */
import { chromium, type Locator, type Page } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { E2E_HOME, E2E_URL } from '../e2e/settings.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'site', 'assets', 'shots')
const WIDTH = 1280
const HEIGHT = 800

const ACME = 'https://acme.awsapps.com/start'
const ADMIN = 'AdministratorAccess'
const READ = 'ReadOnlyAccess'

/** What a user would have set up after a few days: favorites, tags, colors, links, recently opened roles. */
function demoSettings(now: Date): unknown {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
  return {
    version: 1,
    selectedSessionId: ACME,
    global: { logoutFirst: false, sortMode: 'name', defaultRoleName: READ, defaultRegion: 'eu-west-3', visualMode: 'light' },
    sessions: {
      [ACME]: {
        accounts: {
          '300000000002': {
            favorite: true,
            color: '#1E88E5',
            icon: 'mdi-api',
            tags: ['prod', 'api'],
            links: [
              { label: 'Logs', service: 'cloudwatch/home#logsV2:log-groups', region: 'eu-west-3' },
              { label: 'Buckets', service: 's3/buckets' },
            ],
            lastRole: READ,
            openCount: 14,
            lastOpenedAt: ago(4),
          },
          '300000000001': {
            favorite: true,
            color: '#8E24AA',
            icon: 'mdi-cart',
            tags: ['prod', 'shop'],
            links: [{ label: 'Orders table', service: 'dynamodbv2/home#tables', region: 'eu-west-3' }],
            lastRole: ADMIN,
            openCount: 9,
            lastOpenedAt: ago(38),
          },
          '300000000004': { favorite: true, color: '#00897B', icon: 'mdi-database', tags: ['prod', 'data'], openCount: 6, lastRole: READ, lastOpenedAt: ago(130) },
          '300000000003': { tags: ['prod', 'payments'], color: '#F4511E', icon: 'mdi-credit-card-outline', openCount: 3 },
          '400000000002': { tags: ['dev', 'api'], links: [{ label: 'Lambda', service: 'lambda/home#/functions' }], openCount: 5 },
          '222222222222': { tags: ['identity'], icon: 'mdi-shield-account' },
        },
        recents: [
          { accountId: '300000000002', roleName: READ, at: ago(4) },
          { accountId: '300000000001', roleName: ADMIN, at: ago(38) },
          { accountId: '300000000004', roleName: READ, at: ago(130) },
          { accountId: '400000000002', roleName: ADMIN, at: ago(60 * 26) },
        ],
      },
    },
  }
}

type Box = { x: number; y: number; w: number; h: number }
const shots: Record<string, { file: string; boxes: Record<string, Box> }> = {}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.first().boundingBox()
  if (!b) throw new Error(`Not on screen: ${locator}`)
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }
}

async function measure(boxes: Record<string, Locator | Locator[]>): Promise<Record<string, Box>> {
  const measured: Record<string, Box> = {}
  for (const [key, target] of Object.entries(boxes)) {
    const parts = await Promise.all((Array.isArray(target) ? target : [target]).map(box))
    const x = Math.min(...parts.map((b) => b.x))
    const y = Math.min(...parts.map((b) => b.y))
    measured[key] = { x, y, w: Math.max(...parts.map((b) => b.x + b.w)) - x, h: Math.max(...parts.map((b) => b.y + b.h)) - y }
  }
  return measured
}

/** A screenshot with the boxes of its parts (a list of locators: the box around them all), once the page is still. */
async function shoot(page: Page, name: string, boxes: Record<string, Locator | Locator[]>): Promise<void> {
  const png = join(out, `${name}.png`)
  for (let attempt = 0; ; attempt++) {
    await page.waitForTimeout(500) // transitions and menus settle
    const before = await measure(boxes)
    await page.screenshot({ path: png })
    const after = await measure(boxes)
    if (JSON.stringify(before) === JSON.stringify(after)) {
      shots[name] = { file: `${name}.png`, boxes: after }
      break
    }
    if (attempt === 5) throw new Error(`The page keeps moving: ${name}`)
  }
  console.log(`  ${name}`)
}

function webp(): boolean {
  try {
    execFileSync('cwebp', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

async function capture(): Promise<void> {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, colorScheme: 'light' })
  const page = await context.newPage()
  await page.addInitScript((settings) => {
    if (!localStorage.getItem('aws-sessions:settings')) localStorage.setItem('aws-sessions:settings', JSON.stringify(settings))
    window.open = () => ({ opener: {}, close() {}, location: { href: '' } }) as unknown as Window
  }, demoSettings(new Date()))

  const secret = readFileSync(join(E2E_HOME, 'aws-sessions', 'secret'), 'utf8').trim()
  await page.goto(`${E2E_URL}/unlock#${secret}`)
  await page.locator('.account-row').first().waitFor()
  await page.locator('.aws-side-nav__tag').first().waitFor()
  // The fake organization walk pauses on each OU, to show its progress: the tour starts from the finished tree.
  await page.locator('.aws-side-nav').getByText('Sandbox', { exact: true }).waitFor({ timeout: 60_000 })
  await page.locator('.aws-top-nav__user').waitFor()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)

  const row = (name: string) => page.locator('.account-row').filter({ hasText: name })
  const favorites = page.locator('.aws-container').filter({ hasText: 'Favorites' }).first()
  await shoot(page, 'accounts', {
    status: [page.locator('.aws-top-nav__user'), page.locator('.aws-top-nav__status')],
    session: page.locator('.aws-top-nav__utility').first(),
    favorites,
    side: page.locator('.aws-side-nav').first(),
    tags: [page.locator('.aws-side-nav__section').filter({ hasText: 'Tags' }), page.locator('.aws-side-nav__tag').last()],
    search: page.getByRole('textbox').first(),
    cliProfiles: page.getByRole('button', { name: 'CLI profiles' }),
  })

  // The roles of an account, and its links.
  const apiProd = row('api-prod')
  await apiProd.scrollIntoViewIfNeeded()
  await apiProd.getByRole('button', { name: 'Roles of api-prod' }).click()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)
  await shoot(page, 'roles', {
    row: apiProd,
    roles: apiProd.locator('.account-row__role').first(),
    links: apiProd.locator('.account-row__link').first(),
    tags: apiProd.locator('.account-row__badges'),
  })

  // The launcher: a few letters, then the roles of the first match.
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search accounts').pressSequentially('pay', { delay: 40 })
  await shoot(page, 'launcher', { dialog: page.locator('.aws-launcher').first(), input: page.getByLabel('Search accounts'), first: page.getByRole('option').first() })
  await page.getByLabel('Search accounts').fill('api prod')
  await page.waitForTimeout(150)
  await page.keyboard.press('ArrowRight')
  await shoot(page, 'launcher-roles', { dialog: page.locator('.aws-launcher').first(), options: page.getByRole('listbox').first() })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // Tags: filter on one.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.locator('.aws-side-nav__tag').filter({ hasText: 'prod' }).click()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)
  await shoot(page, 'tags', {
    tag: page.locator('.aws-side-nav__tag').filter({ hasText: 'prod' }),
    chip: page.getByText('Tag: prod'),
    list: page.locator('.account-row').first(),
  })
  await page.getByLabel('Remove the tag filter').click()

  // Edit account: tags and links.
  await row('shop-prod').getByRole('button', { name: 'Edit' }).click()
  await page.locator('.aws-modal').first().waitFor()
  const modal = page.locator('.aws-modal').first()
  await modal.getByText('Links').first().scrollIntoViewIfNeeded()
  await shoot(page, 'edit', { dialog: modal, tags: modal.getByLabel('Tags'), links: modal.getByLabel('Link page').first() })
  await page.keyboard.press('Escape')

  // CLI profiles of the favorites.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: 'CLI profiles' }).click()
  await page.locator('.aws-modal .aws-code').waitFor()
  await shoot(page, 'profiles', { dialog: page.locator('.aws-modal').first(), code: page.locator('.aws-modal .aws-code').first() })
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Close' }).click()

  // Every session at once, signing in to the one that needs it.
  await page.locator('.aws-top-nav__utility').click()
  await page.locator('.v-list-item').filter({ hasText: 'All sessions' }).first().waitFor()
  await shoot(page, 'session-menu', { menu: page.locator('.v-overlay__content .v-list').first(), all: page.locator('.v-list-item').filter({ hasText: 'All sessions' }).first() })
  await page.locator('.v-list-item').filter({ hasText: 'All sessions' }).first().click()
  const notice = page.locator('.v-alert').filter({ hasText: 'legacy-corp' })
  await notice.waitFor()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)
  await shoot(page, 'all-sessions', { notice, label: page.locator('.aws-top-nav__utility').first(), tree: page.locator('.aws-side-nav').first() })
  await notice.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('.account-row__session').filter({ hasText: 'legacy-corp' }).first().waitFor({ timeout: 20_000 })
  await notice.waitFor({ state: 'detached' })
  const legacy = page.locator('.account-row').filter({ hasText: 'legacy-main' })
  await legacy.scrollIntoViewIfNeeded()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)
  await shoot(page, 'all-signed-in', { row: legacy, session: legacy.locator('.account-row__session'), tree: page.locator('.aws-side-nav').first() })

  // Dark mode, from Settings.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await page.locator('.aws-modal__footer').getByRole('button', { name: 'Save' }).click()
  await page.locator('.v-theme--dark.v-application').waitFor()
  await page.mouse.move(WIDTH - 5, HEIGHT - 5)
  await shoot(page, 'dark', { list: page.locator('.account-row').first(), favorites })

  await browser.close()

  const convert = webp()
  for (const shot of Object.values(shots)) {
    if (!convert) continue
    const png = join(out, shot.file)
    const file = shot.file.replace(/\.png$/, '.webp')
    execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', png, '-o', join(out, file)])
    rmSync(png)
    shot.file = file
  }
  writeFileSync(
    join(root, 'site', 'assets', 'shots.js'),
    `// Written by scripts/capture-site.ts: the tour's screens (${WIDTH}×${HEIGHT} CSS pixels) and the boxes it zooms on.\n` +
      `window.SHOTS = ${JSON.stringify({ width: WIDTH, height: HEIGHT, shots }, null, 2)}\n`,
  )
}

// The server in fake mode, as for the browser tests.
const server = spawn(process.execPath, [join(root, 'e2e', 'serve.ts')], { stdio: ['ignore', 'pipe', 'inherit'] })
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${E2E_URL}/`)).ok) break
    } catch {
      if (i > 80) throw new Error('The server did not start.')
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  console.log('Capturing:')
  await capture()
} finally {
  server.kill('SIGINT')
}
