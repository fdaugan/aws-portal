import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, settle } from '../test-utils/mount.ts'
import { ACME_ID, twoSessions } from '../test-utils/sessions.ts'

const mockApi = vi.hoisted(() => ({ profiles: vi.fn() }))
vi.mock('../api/client.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client.ts')>()),
  api: mockApi,
}))
const { default: AccountList } = await import('./AccountList.vue')
const { default: FavoritesBar } = await import('./FavoritesBar.vue')

const wait = async () => {
  await new Promise((r) => setTimeout(r, 30))
  await settle()
}
const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)!
const blocks = () => document.querySelector('.aws-modal .aws-code')?.textContent ?? ''

describe('CLI profiles', () => {
  beforeEach(() => {
    mockApi.profiles.mockReset().mockResolvedValue([{ name: 'default' }])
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

  it('give each role a profile ready to paste, in the account default region', async () => {
    const { el, unmount } = mount(AccountList)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { defaultRegion: 'eu-west-3' })
    await settle()
    el.querySelector<HTMLButtonElement>('[aria-label="Roles of acme-billing"]')!.click()
    await settle()
    const role = [...el.querySelectorAll('.account-row__role')].find((r) => r.textContent?.includes('ReadOnly'))!
    button(role, 'CLI profile').click()
    await wait()
    expect(document.querySelector('.aws-modal')?.textContent).toContain('CLI profile')
    expect(blocks()).toBe(
      ['[profile acme-billing.readonly]', 'sso_session = acme', 'sso_account_id = 111111111111', 'sso_role_name = ReadOnly', 'region = eu-west-3', ''].join('\n'),
    )
    unmount()
  })

  it('name a profile already in the config instead of repeating it', async () => {
    mockApi.profiles.mockResolvedValue([{ name: 'billing-ro', sessionId: ACME_ID, accountId: '111111111111', roleName: 'ReadOnly' }])
    const { el, unmount } = mount(AccountList)
    twoSessions()
    await settle()
    el.querySelector<HTMLButtonElement>('[aria-label="Roles of acme-billing"]')!.click()
    await settle()
    const role = [...el.querySelectorAll('.account-row__role')].find((r) => r.textContent?.includes('ReadOnly'))!
    button(role, 'CLI profile').click()
    await wait()
    expect(document.querySelector('.aws-modal')?.textContent).toContain('Already in your config as billing-ro')
    expect(document.querySelector('.aws-modal .aws-code')).toBeNull()
    unmount()
  })

  it('cover every favorite with its one-click role, and list those without one', async () => {
    const { el, unmount } = mount(FavoritesBar)
    const { settings } = twoSessions()
    settings.toggleFavorite(ACME_ID, '111111111111')
    settings.toggleFavorite(ACME_ID, '222222222222')
    await settle()
    button(el, 'CLI profiles').click()
    await wait()
    expect(blocks()).toContain('[profile acme-web.admin]')
    expect(blocks()).not.toContain('acme-billing')
    expect(document.querySelector('.aws-modal')?.textContent).toContain('No role to use for acme-billing')
    unmount()
  })

  it('warn that names may repeat when the config cannot be read', async () => {
    mockApi.profiles.mockRejectedValue(new Error('down'))
    const { el, unmount } = mount(FavoritesBar)
    const { settings } = twoSessions()
    settings.toggleFavorite(ACME_ID, '222222222222')
    await settle()
    button(el, 'CLI profiles').click()
    await wait()
    expect(document.querySelector('.aws-modal')?.textContent).toContain('could not be read')
    expect(blocks()).toContain('[profile acme-web.admin]')
    unmount()
  })
})
