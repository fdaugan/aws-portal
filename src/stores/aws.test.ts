import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccountWithRoles, SessionInfo } from '../../shared/api-types.ts'
import { ApiError } from '../api/client.ts'

const mockApi = vi.hoisted(() => ({
  sessions: vi.fn(),
  login: vi.fn(),
  accounts: vi.fn(),
  console: vi.fn(),
  credentials: vi.fn(),
  orgDiscover: vi.fn(),
  orgPaths: vi.fn(),
  whoami: vi.fn(),
  unlock: vi.fn(),
}))
vi.mock('../api/client.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client.ts')>()),
  api: mockApi,
}))

const { useAwsStore } = await import('./aws.ts')
const { useSettingsStore } = await import('./settings.ts')

const A = 'https://a.awsapps.com/start'
const B = 'https://b.awsapps.com/start'
const session = (id: string, status: 'valid' | 'expired'): SessionInfo => ({
  id,
  name: id.slice(8, 9),
  startUrl: id,
  ssoRegion: 'eu-west-1',
  token: { status },
  canSignIn: true,
  loginCommand: 'aws sso login',
})
const accounts: AccountWithRoles[] = [
  { accountId: '111111111111', accountName: 'mgmt', roles: ['ReadOnly', 'Admin'] },
  { accountId: '222222222222', accountName: 'app', roles: ['Admin'] },
]

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  for (const fn of Object.values(mockApi)) fn.mockReset()
  mockApi.orgDiscover.mockResolvedValue({
    managementAccountId: '111111111111',
    delegatedIdentityCenterAccountId: '111111111111',
    delegatedDetected: false,
  })
  mockApi.orgPaths.mockResolvedValue({ '111111111111': 'Root', '222222222222': 'Root/Prod' })
  mockApi.whoami.mockResolvedValue({ userName: 'alice@example.com' })
})
afterEach(() => vi.useRealTimers())

describe('session status', () => {
  it('checks the sessions again shortly before an access token expires, so a renewal shows without a reload', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-18T12:00:00Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const soon: SessionInfo = { ...session(A, 'valid'), token: { status: 'valid', expiresAt: '2026-12-18T12:20:00.000Z', renewable: true } }
    const renewed: SessionInfo = { ...soon, token: { ...soon.token, expiresAt: '2026-12-18T13:16:00.000Z' } }
    mockApi.sessions.mockResolvedValueOnce([soon]).mockResolvedValue([renewed])
    const store = useAwsStore()
    await store.loadSessions()
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(mockApi.sessions).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000) // 12:16, 4 minutes before the expiry
    expect(mockApi.sessions).toHaveBeenCalledTimes(2)
    expect(store.currentSession?.token.expiresAt).toBe('2026-12-18T13:16:00.000Z')
    // Then again before the new expiry, not sooner.
    await vi.advanceTimersByTimeAsync(55 * 60_000)
    expect(mockApi.sessions).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(mockApi.sessions).toHaveBeenCalledTimes(3)
  })
})

describe('a sign-in outside the app', () => {
  const fresh = () => new Date(Date.now() - 5 * 60_000)

  it('reads the list of another session that turns valid, in All sessions', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'expired')])
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    settings.selectSession(A)
    settings.setAccountsCache(A, accounts, fresh())
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.showAllSessions()
    expect(mockApi.accounts).not.toHaveBeenCalled()
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid')]) // aws sso login in a terminal
    await store.loadSessions()
    expect(mockApi.accounts.mock.calls).toEqual([[B]])
    expect(store.accountsOf(B)).toEqual(accounts)
  })

  it('reads the list of the selected session when it turns valid', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'expired')])
    mockApi.accounts.mockRejectedValueOnce(new ApiError(401, 'TOKEN_EXPIRED', 'Sign in again')).mockResolvedValue(accounts)
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(store.accountsError?.code).toBe('TOKEN_EXPIRED')
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    await store.loadSessions()
    expect(mockApi.accounts).toHaveBeenCalledTimes(2)
    expect(store.accountsError).toBeUndefined()
    expect(store.accounts).toEqual(accounts)
  })

  it('checks the sessions again when the page comes back into view', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    const store = useAwsStore()
    await store.init()
    const calls = mockApi.sessions.mock.calls.length
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(mockApi.sessions.mock.calls.length).toBe(calls + 1))
  })
})

describe('currentSession', () => {
  it('falls back to the first valid session when the remembered one is gone', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'expired'), session(B, 'valid')])
    useSettingsStore().selectSession('https://gone.awsapps.com/start')
    const store = useAwsStore()
    await store.loadSessions()
    expect(store.currentSession?.id).toBe(B)
  })
})

describe('loadAccounts', () => {
  it('shows an old copy of the accounts while fresh ones load, then the fresh ones', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    const settings = useSettingsStore()
    settings.setAccountsCache(A, [accounts[1]!], new Date(Date.now() - 2 * 60 * 60_000))
    settings.setOrg(A, { managementAccountId: '111111111111' })
    let resolve!: (v: AccountWithRoles[]) => void
    mockApi.accounts.mockReturnValue(new Promise((r) => (resolve = r)))
    const store = useAwsStore()
    await store.loadSessions()
    const loading = store.loadAccounts()
    expect(store.accounts).toEqual([accounts[1]])
    resolve(accounts)
    await loading
    expect(store.accounts).toEqual(accounts)
    expect(settings.session(A).accountsCache?.accounts).toEqual(accounts)
  })

  it('detects the organization once and reads OU paths with the management account', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    settings.setGlobal({ defaultRoleName: 'Admin' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(mockApi.orgDiscover).toHaveBeenCalledTimes(1)
    expect(mockApi.orgDiscover.mock.calls[0][0]).toMatchObject({ sessionId: A, preferredRoleName: 'Admin' })
    expect(settings.session(A).orgReader).toEqual({ source: 'management', accountId: '111111111111', roleName: 'Admin' })
    expect(mockApi.orgPaths).toHaveBeenCalledWith(
      { sessionId: A, accountId: '111111111111', roleName: 'Admin' },
      expect.any(Function),
    )
    expect(settings.session(A).orgPaths?.byAccount).toEqual({ '111111111111': 'Root', '222222222222': 'Root/Prod' })
    await store.loadAccounts()
    expect(mockApi.orgDiscover).toHaveBeenCalledTimes(1)
  })

  it('shows which step of the organization reading runs, with the walk progress, then clears it', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    const settings = useSettingsStore()
    settings.setGlobal({ defaultRoleName: 'Admin' })
    const store = useAwsStore()
    await store.loadSessions()
    store.accounts = accounts
    const seen: unknown[] = []
    mockApi.orgDiscover.mockImplementationOnce(async () => {
      seen.push({ ...store.orgProgress })
      return { managementAccountId: '111111111111', delegatedIdentityCenterAccountId: '111111111111', delegatedDetected: false }
    })
    mockApi.orgPaths.mockImplementationOnce(async (_req: unknown, onProgress?: (p: unknown) => void) => {
      seen.push({ ...store.orgProgress })
      onProgress?.({ ousRead: 1, ousLeft: 2, accounts: 1 })
      seen.push({ ...store.orgProgress })
      return { '111111111111': 'Root' }
    })
    await store.discoverOrg()
    expect(seen).toEqual([
      { step: 'discover' },
      { step: 'paths' },
      { step: 'paths', ousRead: 1, ousLeft: 2, accounts: 1 },
    ])
    expect(store.orgProgress).toBeUndefined()
  })

  it('names the user once per page with the default permission set, without waiting for the organization', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    let namedBeforeOrg = false
    mockApi.orgPaths.mockImplementation(async () => {
      namedBeforeOrg = useSettingsStore().session(A).userName === 'alice@example.com'
      return {}
    })
    const settings = useSettingsStore()
    settings.setGlobal({ defaultRoleName: 'Admin' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(mockApi.whoami).toHaveBeenCalledWith({ sessionId: A, accountId: '111111111111', roleName: 'Admin' })
    expect(settings.session(A).userName).toBe('alice@example.com')
    expect(namedBeforeOrg).toBe(true)
    await store.loadAccounts()
    expect(mockApi.whoami).toHaveBeenCalledTimes(1)
  })

  it('keeps the remembered user name when it cannot be read again', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    mockApi.whoami.mockRejectedValue(new Error('denied'))
    const settings = useSettingsStore()
    settings.setUserName(A, 'alice@example.com')
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(mockApi.whoami).toHaveBeenCalledWith({ sessionId: A, accountId: '111111111111', roleName: 'ReadOnly' })
    expect(settings.session(A).userName).toBe('alice@example.com')
    expect(store.accountsError).toBeUndefined()
  })

  it('does not run detection again after it failed once on this page', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    mockApi.orgDiscover.mockRejectedValue(new Error('denied'))
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    await store.loadAccounts()
    expect(mockApi.orgDiscover).toHaveBeenCalledTimes(1)
    expect(store.orgError).toBe('denied')
  })

  it('keeps a copy read less than an hour ago without reading the list again', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-18T12:00:00Z'), toFake: ['Date'] })
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    const settings = useSettingsStore()
    settings.setAccountsCache(A, accounts, new Date('2026-12-18T11:01:00Z'))
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(mockApi.accounts).not.toHaveBeenCalled()
    expect(store.accounts).toEqual(accounts)
    expect(store.loading.accounts).toBe(false)
  })

  it('reads the list again when the copy is an hour old, or on Refresh', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-18T12:00:00Z'), toFake: ['Date'] })
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    settings.setAccountsCache(A, [accounts[1]!], new Date('2026-12-18T11:00:00Z'))
    await store.loadAccounts()
    expect(mockApi.accounts).toHaveBeenCalledTimes(1)
    await store.loadAccounts({ force: true })
    expect(mockApi.accounts).toHaveBeenCalledTimes(2)
  })

  it('reads the list of a session that is not signed in, so that the sign-in prompt shows', async () => {
    const { ApiError } = await import('../api/client.ts')
    mockApi.sessions.mockResolvedValue([session(A, 'expired')])
    mockApi.accounts.mockRejectedValue(new ApiError(401, 'TOKEN_EXPIRED', 'expired'))
    useSettingsStore().setAccountsCache(A, accounts)
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(store.accountsError?.code).toBe('TOKEN_EXPIRED')
    expect(store.accounts).toEqual(accounts)
  })

  it('keeps an expired-token error for the sign-in prompt', async () => {
    const { ApiError } = await import('../api/client.ts')
    mockApi.sessions.mockResolvedValue([session(A, 'expired')])
    mockApi.accounts.mockRejectedValue(new ApiError(401, 'TOKEN_EXPIRED', 'expired'))
    const store = useAwsStore()
    await store.loadSessions()
    await store.loadAccounts()
    expect(store.accountsError?.code).toBe('TOKEN_EXPIRED')
  })
})

describe('all sessions', () => {
  const fresh = () => new Date(Date.now() - 5 * 60_000)

  it('reads, for every other session, only a list not read in the last hour, and none of a signed-out one', async () => {
    const C = 'https://c.awsapps.com/start'
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid'), session(C, 'expired')])
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    settings.selectSession(A)
    settings.setAccountsCache(A, accounts, fresh())
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.showAllSessions()
    expect(store.allSessions).toBe(true)
    expect(mockApi.accounts.mock.calls).toEqual([[B]])
    expect(store.accountsOf(B)).toEqual(accounts)
    expect(settings.session(B).accountsCache?.accounts).toEqual(accounts)
  })

  it('reads every session again on Refresh', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    for (const id of [A, B]) settings.setAccountsCache(id, accounts, fresh())
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.showAllSessions()
    expect(mockApi.accounts).not.toHaveBeenCalled()
    await store.refreshAccounts()
    expect(mockApi.accounts.mock.calls.map(([id]) => id).sort()).toEqual([A, B])
  })

  it('keeps the error of a session whose list cannot be read', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid')])
    mockApi.accounts.mockRejectedValue(new Error('AccessDenied'))
    const settings = useSettingsStore()
    settings.setAccountsCache(A, accounts, fresh())
    settings.setOrg(A, { managementAccountId: '111111111111' })
    const store = useAwsStore()
    await store.loadSessions()
    await store.showAllSessions()
    expect(store.otherErrors[B]).toBe('AccessDenied')
  })

  it('ends when a session is picked, and is not offered with a single session', async () => {
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid')])
    mockApi.accounts.mockResolvedValue(accounts)
    const store = useAwsStore()
    await store.loadSessions()
    await store.showAllSessions()
    await store.selectSession(B)
    expect(store.allSessions).toBe(false)
    expect(useSettingsStore().settings.global.allSessions).toBe(false)
    useSettingsStore().setGlobal({ allSessions: true })
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    await store.loadSessions()
    expect(store.allSessions).toBe(false)
  })

  it('signs in to another session, then reads its accounts', async () => {
    vi.useFakeTimers()
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'expired')])
    mockApi.login.mockResolvedValue(undefined)
    mockApi.accounts.mockResolvedValue(accounts)
    const settings = useSettingsStore()
    settings.selectSession(A)
    const store = useAwsStore()
    await store.loadSessions()
    const done = store.signIn(B)
    await vi.advanceTimersByTimeAsync(3000)
    expect(mockApi.login).toHaveBeenCalledWith(B)
    mockApi.sessions.mockResolvedValue([session(A, 'valid'), session(B, 'valid')])
    await vi.advanceTimersByTimeAsync(3000)
    await store.loadSessions() // the page coming back into view, from the sign-in page, while the sign-in polls
    await done
    expect(store.currentSession?.id).toBe(A)
    expect(mockApi.accounts.mock.calls).toEqual([[B]]) // once
    expect(store.accountsOf(B)).toEqual(accounts)
  })
})

describe('signIn', () => {
  it('polls until the token is valid, then loads accounts', async () => {
    vi.useFakeTimers()
    mockApi.sessions.mockResolvedValue([session(A, 'expired')])
    mockApi.login.mockResolvedValue(undefined)
    mockApi.accounts.mockResolvedValue(accounts)
    const store = useAwsStore()
    await store.loadSessions()
    const done = store.signIn()
    await vi.advanceTimersByTimeAsync(3000)
    expect(store.loginPending).toBe(true)
    mockApi.sessions.mockResolvedValue([session(A, 'valid')])
    await vi.advanceTimersByTimeAsync(3000)
    await done
    expect(store.loginPending).toBe(false)
    expect(mockApi.accounts).toHaveBeenCalledWith(A)
  })

  // The token was revoked by AWS but is not expired locally: the old token must not end the wait.
  it('waits for a new token when the current one still looks valid', async () => {
    vi.useFakeTimers()
    const validUntil = (expiresAt: string): SessionInfo => ({ ...session(A, 'valid'), token: { status: 'valid', expiresAt } })
    mockApi.sessions.mockResolvedValue([validUntil('2026-12-16T20:00:00Z')])
    mockApi.login.mockResolvedValue(undefined)
    mockApi.accounts.mockResolvedValue(accounts)
    const store = useAwsStore()
    await store.loadSessions()
    const done = store.signIn()
    await vi.advanceTimersByTimeAsync(9000)
    expect(store.loginPending).toBe(true)
    expect(mockApi.accounts).not.toHaveBeenCalled()
    mockApi.sessions.mockResolvedValue([validUntil('2026-12-17T04:00:00Z')])
    await vi.advanceTimersByTimeAsync(3000)
    await done
    expect(store.loginPending).toBe(false)
    expect(mockApi.accounts).toHaveBeenCalledWith(A)
  })

  it('gives up after five minutes', async () => {
    vi.useFakeTimers()
    mockApi.sessions.mockResolvedValue([session(A, 'expired')])
    mockApi.login.mockResolvedValue(undefined)
    const store = useAwsStore()
    await store.loadSessions()
    const done = store.signIn()
    await vi.advanceTimersByTimeAsync(300_000)
    await done
    expect(store.loginPending).toBe(false)
    const calls = mockApi.sessions.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mockApi.sessions.mock.calls.length).toBe(calls)
    expect(mockApi.accounts).not.toHaveBeenCalled()
  })
})
