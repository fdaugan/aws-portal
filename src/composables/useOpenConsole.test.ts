import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccountWithRoles, ConsoleRequest } from '../../shared/api-types.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { LOGOUT_SETTLE_MS, useOpenConsole } from './useOpenConsole.ts'

const S = 'https://acme.awsapps.com/start'
const account: AccountWithRoles = { accountId: '123456789012', accountName: 'prod', roles: ['Admin', 'ReadOnly'] }

function fakeTab() {
  return { location: { href: '' }, opener: {} as unknown, close: vi.fn() }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('useOpenConsole', () => {
  it('opens the tab before waiting for the sign-in URL, then navigates it and records the open', async () => {
    const tab = fakeTab()
    const order: string[] = []
    let resolve!: (v: { url: string }) => void
    const open = vi.fn(() => {
      order.push('open')
      return tab as unknown as Window
    })
    const consoleFn = vi.fn(() => {
      order.push('console')
      return new Promise<{ url: string }>((r) => (resolve = r))
    })
    const { openConsole } = useOpenConsole({ api: { console: consoleFn }, open, notify: vi.fn() })

    const result = openConsole(S, account, 'Admin')
    expect(order).toEqual(['open', 'console'])
    resolve({ url: 'https://signin.aws.amazon.com/federation?Action=login' })
    await expect(result).resolves.toBe('opened')

    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.location.href).toBe('https://signin.aws.amazon.com/federation?Action=login')
    expect(tab.opener).toBeNull()
    const settings = useSettingsStore()
    expect(settings.accountPrefs(S, account.accountId).lastRole).toBe('Admin')
    expect(settings.session(S).recents[0]).toMatchObject({ accountId: account.accountId, roleName: 'Admin' })
  })

  it('sends the account region and the global service and logout preference', async () => {
    const settings = useSettingsStore()
    settings.setGlobal({ defaultRegion: 'us-east-1', defaultService: 'ec2', logoutFirst: false })
    settings.updateAccount(S, account.accountId, { defaultRegion: 'eu-west-3' })
    const consoleFn = vi.fn(async (_req: ConsoleRequest) => ({ url: 'u' }))
    const { openConsole } = useOpenConsole({
      api: { console: consoleFn },
      open: () => fakeTab() as unknown as Window,
      notify: vi.fn(),
    })
    await openConsole(S, account, 'ReadOnly')
    expect(consoleFn).toHaveBeenCalledWith({
      sessionId: S,
      accountId: account.accountId,
      roleName: 'ReadOnly',
      region: 'eu-west-3',
      service: 'ec2',
      logoutFirst: false,
    })
  })

  it('uses the one-click role when none is given', async () => {
    useSettingsStore().setGlobal({ defaultRoleName: 'ReadOnly' })
    const consoleFn = vi.fn(async (_req: ConsoleRequest) => ({ url: 'u' }))
    const { openConsole } = useOpenConsole({
      api: { console: consoleFn },
      open: () => fakeTab() as unknown as Window,
      notify: vi.fn(),
    })
    await expect(openConsole(S, account)).resolves.toBe('opened')
    expect(consoleFn.mock.calls[0][0].roleName).toBe('ReadOnly')
  })

  describe('a saved link', () => {
    const setup = () => {
      const settings = useSettingsStore()
      settings.setGlobal({ defaultRegion: 'us-east-1', defaultService: 'ec2', defaultRoleName: 'ReadOnly' })
      settings.updateAccount(S, account.accountId, { defaultRegion: 'eu-west-3' })
      const consoleFn = vi.fn(async (_req: ConsoleRequest) => ({ url: 'u' }))
      const notify = vi.fn()
      const open = vi.fn(() => fakeTab() as unknown as Window)
      return { consoleFn, notify, open, ...useOpenConsole({ api: { console: consoleFn }, open, notify }) }
    }

    it('opens its page, in its region, with its role', async () => {
      const { openLink, consoleFn } = setup()
      await expect(openLink(S, account, { label: 'Logs', service: 'cloudwatch/home#logsV2:', region: 'eu-west-1', roleName: 'Admin' })).resolves.toBe('opened')
      expect(consoleFn.mock.calls[0]![0]).toMatchObject({ roleName: 'Admin', service: 'cloudwatch/home#logsV2:', region: 'eu-west-1' })
    })

    it('without a region, uses the account default region; with a role no longer granted, the one-click role', async () => {
      const { openLink, consoleFn } = setup()
      await openLink(S, account, { label: 'Logs', service: 'logs', roleName: 'Gone' })
      expect(consoleFn.mock.calls[0]![0]).toMatchObject({ roleName: 'ReadOnly', service: 'logs', region: 'eu-west-3' })
    })

    it('asks for a role when there is none to use, without opening a tab', async () => {
      const { openLink, notify, open } = setup()
      useSettingsStore().setGlobal({ defaultRoleName: undefined })
      await expect(openLink(S, account, { label: 'Logs', service: 'logs' })).resolves.toBe('choose-role')
      expect(open).not.toHaveBeenCalled()
      expect(notify).not.toHaveBeenCalled()
    })
  })

  it('closes the tab and reports the error when the sign-in fails', async () => {
    const tab = fakeTab()
    const notify = vi.fn()
    const { openConsole } = useOpenConsole({
      api: { console: vi.fn(async () => Promise.reject(new Error('ForbiddenException: No access'))) },
      open: () => tab as unknown as Window,
      notify,
    })
    await expect(openConsole(S, account, 'Admin')).resolves.toBe('failed')
    expect(tab.close).toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('ForbiddenException: No access', 'error')
    expect(useSettingsStore().session(S).recents).toEqual([])
  })

  it('sends the tab to the sign-out page, waits, then to the sign-in URL', async () => {
    const hrefs: string[] = []
    const tab = { location: { set href(v: string) { hrefs.push(v) } }, opener: {} as unknown, close: vi.fn() }
    const waits: number[] = []
    const { openConsole } = useOpenConsole({
      api: { console: vi.fn(async () => ({ url: 'LOGIN', logoutUrl: 'LOGOUT' })) },
      open: () => tab as unknown as Window,
      notify: vi.fn(),
      sleep: async (ms) => {
        waits.push(ms)
        expect(hrefs).toEqual(['LOGOUT'])
      },
    })
    await expect(openConsole(S, account, 'Admin')).resolves.toBe('opened')
    expect(hrefs).toEqual(['LOGOUT', 'LOGIN'])
    expect(waits).toEqual([LOGOUT_SETTLE_MS])
    // Browsers only let the opener navigate a cross-origin tab: severing it would strand the tab on the sign-out page.
    expect(tab.opener).not.toBeNull()
  })

  it('goes straight to the sign-in URL when there is no sign-out step', async () => {
    const hrefs: string[] = []
    const tab = { location: { set href(v: string) { hrefs.push(v) } }, opener: {} as unknown, close: vi.fn() }
    const sleep = vi.fn(async () => {})
    const { openConsole } = useOpenConsole({
      api: { console: vi.fn(async () => ({ url: 'LOGIN' })) },
      open: () => tab as unknown as Window,
      notify: vi.fn(),
      sleep,
    })
    await openConsole(S, account, 'Admin')
    expect(hrefs).toEqual(['LOGIN'])
    expect(sleep).not.toHaveBeenCalled()
    expect(tab.opener).toBeNull()
  })

  it('reports a blocked pop-up without asking for a sign-in URL', async () => {
    const consoleFn = vi.fn()
    const notify = vi.fn()
    const { openConsole } = useOpenConsole({ api: { console: consoleFn }, open: () => null, notify })
    await expect(openConsole(S, account, 'Admin')).resolves.toBe('blocked')
    expect(consoleFn).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('Pop-up blocked: allow pop-ups for 127.0.0.1:47820', 'error')
  })

  it('asks for a role when none can be chosen automatically', async () => {
    const open = vi.fn()
    const { openConsole } = useOpenConsole({ api: { console: vi.fn() }, open, notify: vi.fn() })
    await expect(openConsole(S, account)).resolves.toBe('choose-role')
    expect(open).not.toHaveBeenCalled()
  })
})
