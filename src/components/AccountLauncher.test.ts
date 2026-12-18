import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, settle } from '../test-utils/mount.ts'
import { ACME_ACCOUNTS, ACME_ID, LEGACY_ACCOUNTS, LEGACY_ID, twoSessions } from '../test-utils/sessions.ts'

const openConsole = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => 'opened'))
vi.mock('../composables/useOpenConsole.ts', () => ({ useOpenConsole: () => ({ openConsole, openLink: vi.fn() }) }))
const { default: AccountLauncher } = await import('./AccountLauncher.vue')

const wait = async () => {
  await new Promise((r) => setTimeout(r, 30))
  await settle()
}
const key = (target: EventTarget, init: KeyboardEventInit) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
const input = () => document.querySelector<HTMLInputElement>('input[aria-label="Search accounts"]')
const options = () => [...document.querySelectorAll<HTMLElement>('.aws-launcher [role="option"]')]
const names = () => options().map((o) => o.querySelector('.aws-launcher__name')?.textContent?.trim())
async function type(text: string) {
  const field = input()!
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await wait()
}

describe('AccountLauncher', () => {
  beforeEach(() => {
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

  it('opens with Ctrl-K, ⌘K, or / outside a text field', async () => {
    const { unmount } = mount(AccountLauncher)
    twoSessions()
    await settle()
    expect(input()).toBeNull()
    key(document.body, { key: 'k', ctrlKey: true })
    await wait()
    expect(input()).not.toBeNull()
    key(input()!, { key: 'Escape' })
    await wait()
    expect(document.querySelector('.aws-launcher')).toBeNull()

    const field = document.createElement('input')
    document.body.appendChild(field)
    key(field, { key: '/' })
    await wait()
    expect(document.querySelector('.aws-launcher')).toBeNull()
    key(document.body, { key: '/' })
    await wait()
    expect(input()).not.toBeNull()
    unmount()
  })

  it('opens the best match with Enter, with its one-click role', async () => {
    const { unmount } = mount(AccountLauncher, { modelValue: true })
    twoSessions()
    await wait()
    await type('web')
    expect(names()).toEqual(['acme-web'])
    expect(options()[0]!.textContent).toContain('Admin')
    key(input()!, { key: 'Enter' })
    expect(openConsole).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[1], 'Admin')
    unmount()
  })

  it('lists the roles when there is no one-click role, ↓ and Enter picking one', async () => {
    const { unmount } = mount(AccountLauncher, { modelValue: true })
    twoSessions()
    await wait()
    await type('billing')
    expect(options()[0]!.textContent).toContain('Choose a role')
    key(input()!, { key: 'Enter' })
    await wait()
    expect(openConsole).not.toHaveBeenCalled()
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Admin', 'ReadOnly'])
    key(input()!, { key: 'ArrowDown' })
    await wait()
    expect(options()[1]!.getAttribute('aria-selected')).toBe('true')
    key(input()!, { key: 'Enter' })
    expect(openConsole).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[0], 'ReadOnly')
    unmount()
  })

  it('shows the roles of any account with →, and goes back with ←', async () => {
    const { unmount } = mount(AccountLauncher, { modelValue: true })
    twoSessions()
    await wait()
    await type('acme')
    key(input()!, { key: 'ArrowDown' })
    await wait()
    key(input()!, { key: 'ArrowRight' })
    await wait()
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Admin'])
    key(input()!, { key: 'ArrowLeft' })
    await wait()
    expect(names()).toEqual(['acme-billing', 'acme-web'])
    expect(options()[1]!.getAttribute('aria-selected')).toBe('true')
    unmount()
  })

  it('starts with the recently opened, with their role, then the favorites', async () => {
    const { unmount } = mount(AccountLauncher, { modelValue: true })
    const { settings } = twoSessions()
    settings.recordOpen(ACME_ID, '111111111111', 'ReadOnly')
    settings.toggleFavorite(ACME_ID, '222222222222')
    await wait()
    expect(names()).toEqual(['acme-billing', 'acme-web'])
    expect(options()[0]!.textContent).toContain('ReadOnly')
    key(input()!, { key: 'Enter' })
    expect(openConsole).toHaveBeenCalledWith(ACME_ID, ACME_ACCOUNTS[0], 'ReadOnly')
    unmount()
  })

  it('searches every session in the all-sessions list', async () => {
    const { unmount } = mount(AccountLauncher, { modelValue: true })
    twoSessions({ all: true })
    await wait()
    await type('legacy')
    expect(names()).toEqual(['legacy-main'])
    key(input()!, { key: 'Enter' })
    expect(openConsole).toHaveBeenCalledWith(LEGACY_ID, LEGACY_ACCOUNTS[0], 'Admin')
    unmount()
  })
})
