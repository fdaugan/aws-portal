import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAccountViews } from '../domain/listing.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { ACME_ACCOUNTS, ACME_ID, twoSessions } from '../test-utils/sessions.ts'

const { openLink, openConsole } = vi.hoisted(() => ({
  openLink: vi.fn(async (..._args: unknown[]) => 'opened'),
  openConsole: vi.fn(async (..._args: unknown[]) => 'opened'),
}))
vi.mock('../composables/useOpenConsole.ts', () => ({ useOpenConsole: () => ({ openConsole, openLink }) }))

const { default: AccountEditDialog } = await import('./AccountEditDialog.vue')
const { default: AccountList } = await import('./AccountList.vue')
const { default: FavoritesBar } = await import('./FavoritesBar.vue')
const { useServiceIconsStore } = await import('../stores/service-icons.ts')
const { ICON_SVG } = await import('../test-utils/icons.ts')

const LOGS = { label: 'Logs', service: 'cloudwatch/home#logsV2:', region: 'eu-west-1' }

describe('links', () => {
  beforeEach(() => {
    openLink.mockReset().mockResolvedValue('opened')
    openConsole.mockClear()
    vi.stubGlobal('visualViewport', {
      width: 1440, height: 900, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
      addEventListener() {}, removeEventListener() {},
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  function editDialog(prefs: Parameters<ReturnType<typeof twoSessions>['settings']['updateAccount']>[2] = {}) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const { settings } = twoSessions()
    if (Object.keys(prefs).length) settings.updateAccount(ACME_ID, '111111111111', prefs)
    const [view] = buildAccountViews(ACME_ACCOUNTS, settings.session(ACME_ID), { id: ACME_ID, name: 'acme' })
    const dialog = mount(AccountEditDialog, { target: { sessionId: ACME_ID, view } }, pinia)
    return { settings, dialog }
  }
  const type = async (selector: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(selector)!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
  }
  const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)!

  it('are added in Edit account, a console URL becoming its page and region', async () => {
    const { settings, dialog } = editDialog()
    await settle()
    button('Add link').click()
    await settle()
    await type('input[aria-label="Link label"]', 'Logs')
    await type('input[aria-label="Link page"]', 'https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#logsV2:')
    button('Save').click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').links).toEqual([LOGS])
    dialog.unmount()
  })

  it("suggest the services of the catalog, with their icons, for a link's page", async () => {
    const { settings, dialog } = editDialog()
    useServiceIconsStore().replace({ source: 'p', icons: { 'Arch_Amazon-DynamoDB_16.svg': ICON_SVG } })
    await settle()
    button('Add link').click()
    await settle()
    await type('input[aria-label="Link label"]', 'Tables')
    document.querySelector<HTMLInputElement>('input[aria-label="Link page"]')!.focus()
    await type('input[aria-label="Link page"]', 'dyn')
    await new Promise((r) => setTimeout(r, 30))
    await settle()
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim() === 'DynamoDB')!
    expect(option.querySelector('img')?.getAttribute('src')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
    option.click()
    await settle()
    button('Save').click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').links).toEqual([{ label: 'Tables', service: 'dynamodb' }])
    dialog.unmount()
  })

  it('are not saved while one is unusable, and the dialog says why', async () => {
    const { settings, dialog } = editDialog()
    await settle()
    button('Add link').click()
    await settle()
    await type('input[aria-label="Link label"]', 'Docs')
    await type('input[aria-label="Link page"]', 'https://docs.aws.amazon.com/')
    button('Save').click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').links).toBeUndefined()
    expect(alerts()).toEqual(["This web address isn't an AWS console page: paste a console URL (https://…console.aws.amazon.com/…), or type a path."])
    dialog.unmount()
  })

  // Vuetify's fields each have an empty message area with this role: only the ones with text count.
  const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent?.trim()).filter(Boolean)
  const hasError = (selector: string) => !!document.querySelector(selector)?.closest('.v-input--error')

  it('say what a link misses, then follow as it is filled, without saving again', async () => {
    const { settings, dialog } = editDialog()
    await settle()
    button('Add link').click()
    await settle()
    await type('input[aria-label="Link page"]', 'vpc')
    button('Save').click()
    await settle()
    expect(alerts()).toEqual(['Add a label: the name shown under the account.'])
    expect(hasError('input[aria-label="Link label"]')).toBe(true)
    expect(hasError('input[aria-label="Link page"]')).toBe(false)
    await type('input[aria-label="Link label"]', 'VPC')
    expect(alerts()).toEqual([])
    expect(hasError('input[aria-label="Link label"]')).toBe(false)
    button('Save').click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').links).toEqual([{ label: 'VPC', service: 'vpc' }])
    dialog.unmount()
  })

  it('check a new link once it is left, before any Save', async () => {
    const { dialog } = editDialog()
    await settle()
    button('Add link').click()
    await settle()
    await type('input[aria-label="Link label"]', 'Docs')
    expect(alerts()).toEqual([])
    await type('input[aria-label="Link page"]', 'https://docs.aws.amazon.com/')
    document.querySelector('.account-edit__link')!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    await settle()
    expect(alerts()).toEqual(["This web address isn't an AWS console page: paste a console URL (https://…console.aws.amazon.com/…), or type a path."])
    dialog.unmount()
  })

  it('check a saved link as soon as it changes', async () => {
    const { dialog } = editDialog({ links: [{ label: 'VPC', service: 'vpc' }] })
    await settle()
    expect(alerts()).toEqual([])
    await type('input[aria-label="Link label"]', '')
    expect(alerts()).toEqual(['Add a label: the name shown under the account.'])
    dialog.unmount()
  })

  it('flag a tag too long as soon as it is added, and wait for it before saving', async () => {
    const { settings, dialog } = editDialog()
    await settle()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Tags"]')!
    input.focus()
    input.value = 'x'.repeat(41)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(document.body.textContent).toContain(`“${'x'.repeat(41)}” is longer than 40 characters: shorten it or remove it.`)
    button('Save').click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').tags).toBeUndefined()
    expect(document.querySelector('input[aria-label="Tags"]')).not.toBeNull()
    dialog.unmount()
  })

  it('show on the account row and open their page', async () => {
    const { el, unmount } = mount(AccountList)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS] })
    await settle()
    const link = el.querySelector<HTMLButtonElement>('.account-row .account-row__link')!
    expect(link.textContent?.trim()).toBe('Logs')
    link.click()
    expect(openLink).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[0], LOGS)
    unmount()
  })

  it('without a role to use, list the roles to pick one, then open with it', async () => {
    openLink.mockResolvedValue('choose-role')
    const { el, unmount } = mount(AccountList)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS] })
    await settle()
    el.querySelector<HTMLButtonElement>('.account-row .account-row__link')!.click()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    const roles = [...document.querySelectorAll<HTMLElement>('[aria-label="Open Logs as"] .v-list-item')]
    expect(roles.map((r) => r.textContent?.trim())).toEqual(['Admin', 'ReadOnly'])
    roles[1]!.click()
    expect(openConsole).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[0], 'ReadOnly', LOGS)
    unmount()
  })

  it('show on the favorite card', async () => {
    const { el, unmount } = mount(FavoritesBar)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS], favorite: true })
    await settle()
    el.querySelector<HTMLButtonElement>('.favorite .account-row__link')!.click()
    expect(openLink).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[0], LOGS)
    unmount()
  })

  it('show the icon of their service once service icons are loaded', async () => {
    const { el, unmount } = mount(AccountList)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { links: [LOGS, { label: 'Models', service: 'sagemaker/home' }] })
    await settle()
    expect(el.querySelector('.account-row__link img')).toBeNull()
    useServiceIconsStore().replace({ source: 'p', icons: { 'Arch_Amazon-CloudWatch_16.svg': ICON_SVG } })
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
    useServiceIconsStore().replace({ source: 'p', icons: { 'Arch_Amazon-CloudWatch_16.svg': ICON_SVG } })
    await settle()
    expect(el.querySelector('.favorite .account-row__link img')).not.toBeNull()
    unmount()
  })
})
