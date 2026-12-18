import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AccountWithRoles, OrgPathsProgress, SessionId, SessionInfo } from '../../shared/api-types.ts'
import { ApiError, LOCKED_EVENT, api } from '../api/client.ts'
import { defaultReaderRole, discoveryCandidates, readerAccountId } from '../domain/org.ts'
import { nextStatusCheck } from '../domain/session-status.ts'
import type { OrgReaderSource } from '../domain/settings-schema.ts'
import { handleUnlock } from '../unlock.ts'
import { useSettingsStore } from './settings.ts'

/** A list of accounts read this recently is used as it is: reading it again costs one call per account. */
export const ACCOUNTS_MAX_AGE_MS = 60 * 60_000
export const LOGIN_POLL_MS = 3000
export const LOGIN_TIMEOUT_MS = 300_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Data fetched from the local server for the current page; not persisted. */
export const useAwsStore = defineStore('aws', () => {
  const settings = useSettingsStore()

  const sessions = ref<SessionInfo[]>([])
  const accounts = ref<AccountWithRoles[]>([])
  const locked = ref(false)
  const loading = ref({ sessions: false, accounts: false, others: false, org: false })
  const loginPending = ref(false)
  const accountsError = ref<ApiError | undefined>()
  const sessionsError = ref<string | undefined>()
  const orgError = ref<string | undefined>()
  /** Why the list of a session other than the selected one could not be read, in the all-sessions list. */
  const otherErrors = ref<Record<SessionId, string>>({})
  /** The organization reading under way: finding its accounts, then walking its OUs. */
  const orgProgress = ref<{ step: 'discover' } | ({ step: 'paths' } & Partial<OrgPathsProgress>) | undefined>()
  const discoveryTried = new Set<SessionId>()
  const namedSessions = new Set<SessionId>()

  const currentSession = computed<SessionInfo | undefined>(() => {
    const list = sessions.value
    return (
      list.find((s) => s.id === settings.settings.selectedSessionId) ??
      list.find((s) => s.token.status === 'valid') ??
      list[0]
    )
  })

  /** The list covers every session: chosen in the session menu, offered from two sessions on. */
  const allSessions = computed(() => !!settings.settings.global.allSessions && sessions.value.length > 1)

  /** The accounts of a session: the selected one's as just read, the others' as last read. */
  function accountsOf(id: SessionId): AccountWithRoles[] {
    return id === currentSession.value?.id ? accounts.value : (settings.settings.sessions[id]?.accountsCache?.accounts ?? [])
  }

  async function init(): Promise<void> {
    window.addEventListener(LOCKED_EVENT, () => (locked.value = true))
    // Back on the page, maybe from a sign-in in a terminal or another tab: the statuses may have changed.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !locked.value) void loadSessions()
    })
    if ((await handleUnlock(window.location, window.history, api)) === 'failed') {
      locked.value = true
      return
    }
    await loadSessions()
    if (locked.value) return
    await Promise.all([loadAccounts(), allSessions.value ? loadOtherAccounts() : undefined])
  }

  let statusCheck: ReturnType<typeof setTimeout> | undefined
  /** Sessions with a sign-in started here: `signIn` reads their accounts when it ends. */
  const signingIn = new Set<SessionId>()

  /** Fetches the sessions, then reads the accounts of those signed in outside the app since the last fetch. */
  async function loadSessions(): Promise<void> {
    const before = new Map(sessions.value.map((s) => [s.id, s.token.status]))
    loading.value.sessions = true
    try {
      sessions.value = await api.sessions()
      sessionsError.value = undefined
      locked.value = false
      scheduleStatusCheck()
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'LOCKED')) sessionsError.value = message(e)
      return
    } finally {
      loading.value.sessions = false
    }
    const signedIn = sessions.value.filter(
      (s) => s.token.status === 'valid' && before.has(s.id) && before.get(s.id) !== 'valid' && !signingIn.has(s.id),
    )
    await Promise.all([
      signedIn.some((s) => s.id === currentSession.value?.id) ? loadAccounts() : undefined,
      allSessions.value && signedIn.some((s) => s.id !== currentSession.value?.id) ? loadOtherAccounts() : undefined,
    ])
  }

  /** Fetches the sessions again when the first access token is due for renewal, so the status stays current. */
  function scheduleStatusCheck(): void {
    clearTimeout(statusCheck)
    const now = new Date()
    const delays = sessions.value.flatMap((s) => nextStatusCheck(s.token, now) ?? [])
    if (delays.length) statusCheck = setTimeout(() => void loadSessions(), Math.min(...delays))
  }

  async function selectSession(id: SessionId): Promise<void> {
    settings.selectSession(id)
    settings.setGlobal({ allSessions: false })
    await loadAccounts()
  }

  async function showAllSessions(): Promise<void> {
    settings.setGlobal({ allSessions: true })
    await loadOtherAccounts()
  }

  /** Reads the list again: the selected session's, and every other one's when the list covers them all. */
  async function refreshAccounts(): Promise<void> {
    await Promise.all([loadAccounts({ force: true }), allSessions.value ? loadOtherAccounts({ force: true }) : undefined])
  }

  /**
   * Reads the lists of the sessions other than the selected one, by the same rule as `loadAccounts`, except that a
   * session needing a sign-in is not read: its notice comes from its token status.
   */
  async function loadOtherAccounts(opts: { force?: boolean } = {}): Promise<void> {
    const others = sessions.value.filter((s) => s.id !== currentSession.value?.id && s.token.status === 'valid')
    const due = others.filter((s) => {
      const cache = settings.settings.sessions[s.id]?.accountsCache
      return opts.force || !cache || Date.now() - Date.parse(cache.fetchedAt) >= ACCOUNTS_MAX_AGE_MS
    })
    if (!due.length) return
    loading.value.others = true
    try {
      await Promise.all(due.map((s) => readOther(s.id)))
    } finally {
      loading.value.others = false
    }
  }

  async function readOther(id: SessionId): Promise<void> {
    try {
      settings.setAccountsCache(id, await api.accounts(id))
      const { [id]: _, ...rest } = otherErrors.value
      otherErrors.value = rest
    } catch (e) {
      otherErrors.value = { ...otherErrors.value, [id]: message(e) }
    }
  }

  /** Shows the saved list at once; reads it again when it is old, the session is not signed in, or on `force`. */
  async function loadAccounts(opts: { force?: boolean } = {}): Promise<void> {
    const id = currentSession.value?.id
    if (!id) {
      accounts.value = []
      return
    }
    const cache = settings.session(id).accountsCache
    accounts.value = cache?.accounts ?? []
    accountsError.value = undefined
    const fresh = cache && Date.now() - Date.parse(cache.fetchedAt) < ACCOUNTS_MAX_AGE_MS
    if (fresh && !opts.force && currentSession.value?.token.status === 'valid') {
      void loadUserName(id, cache.accounts)
      await discoverOnce(id)
      return
    }
    loading.value.accounts = true
    try {
      const list = await api.accounts(id)
      if (currentSession.value?.id !== id) return // the user switched session meanwhile
      accounts.value = list
      settings.setAccountsCache(id, list)
      void loadUserName(id, list)
    } catch (e) {
      if (currentSession.value?.id === id) {
        accountsError.value = e instanceof ApiError ? e : new ApiError(0, 'NETWORK', message(e))
      }
      return
    } finally {
      loading.value.accounts = false
    }
    await discoverOnce(id)
  }

  /** Finds the organization of a session the first time its accounts are known, once per page. */
  async function discoverOnce(id: SessionId): Promise<void> {
    const s = settings.session(id)
    if (!s.org && !s.orgReader && !discoveryTried.has(id)) {
      discoveryTried.add(id)
      await discoverOrg()
    }
  }

  /** Reads the user name once per session and page, through one role; the remembered one stays on failure. */
  async function loadUserName(id: SessionId, list: AccountWithRoles[]): Promise<void> {
    if (namedSessions.has(id)) return
    namedSessions.add(id)
    const s = settings.session(id)
    const preferred = settings.settings.global.defaultRoleName
    const withPreferred = preferred ? list.find((a) => a.roles.includes(preferred)) : undefined
    const first = list.find((a) => a.roles.length)
    const role = s.orgReader
      ? { accountId: s.orgReader.accountId, roleName: s.orgReader.roleName }
      : withPreferred
        ? { accountId: withPreferred.accountId, roleName: preferred! }
        : first && { accountId: first.accountId, roleName: first.roles[0]! }
    if (!role) return
    try {
      const { userName } = await api.whoami({ sessionId: id, ...role })
      settings.setUserName(id, userName)
    } catch {
      // Not worth a message: the name is a convenience, and the last one seen stays.
    }
  }

  /** Signs in to a session (the selected one by default), then reads its accounts. */
  async function signIn(id: SessionId | undefined = currentSession.value?.id): Promise<void> {
    if (!id) return
    // A token revoked by AWS still looks valid locally: then only a new expiry means the sign-in finished.
    const before = sessions.value.find((s) => s.id === id)?.token
    const signedIn = (t?: SessionInfo['token']) =>
      t?.status === 'valid' && (before?.status !== 'valid' || t.expiresAt !== before.expiresAt)
    await api.login(id)
    loginPending.value = true
    signingIn.add(id)
    const started = Date.now()
    try {
      while (Date.now() - started < LOGIN_TIMEOUT_MS) {
        await sleep(LOGIN_POLL_MS)
        await loadSessions()
        if (signedIn(sessions.value.find((s) => s.id === id)?.token)) {
          loginPending.value = false
          if (id === currentSession.value?.id) await loadAccounts()
          else await readOther(id)
          return
        }
      }
    } finally {
      loginPending.value = false
      signingIn.delete(id)
    }
  }

  async function discoverOrg(): Promise<void> {
    const id = currentSession.value?.id
    if (!id) return
    const s = settings.session(id)
    const defaultRoleName = settings.settings.global.defaultRoleName
    loading.value.org = true
    orgError.value = undefined
    orgProgress.value = { step: 'discover' }
    try {
      const result = await api.orgDiscover({
        sessionId: id,
        candidates: discoveryCandidates(s, accounts.value, defaultRoleName),
        ...(defaultRoleName ? { preferredRoleName: defaultRoleName } : {}),
      })
      settings.setOrg(id, { ...result, detectedAt: new Date().toISOString() })
      if (!s.orgReader) {
        const roles = accounts.value.find((a) => a.accountId === result.managementAccountId)?.roles ?? []
        const roleName = defaultReaderRole(roles, defaultRoleName)
        if (roleName) settings.setOrgReader(id, { source: 'management', accountId: result.managementAccountId, roleName })
      }
    } catch (e) {
      orgError.value = message(e)
      orgProgress.value = undefined
      return
    } finally {
      loading.value.org = false
    }
    await refreshOrgPaths()
  }

  async function refreshOrgPaths(): Promise<void> {
    const id = currentSession.value?.id
    const reader = id ? settings.session(id).orgReader : undefined
    if (!id || !reader) {
      orgProgress.value = undefined
      return
    }
    loading.value.org = true
    orgError.value = undefined
    orgProgress.value = { step: 'paths' }
    try {
      const paths = await api.orgPaths(
        { sessionId: id, accountId: reader.accountId, roleName: reader.roleName },
        (p) => (orgProgress.value = { step: 'paths', ...p }),
      )
      settings.setOrgPaths(id, paths)
    } catch (e) {
      orgError.value = message(e)
    } finally {
      loading.value.org = false
      orgProgress.value = undefined
    }
  }

  /** Choose which account reads OU paths; `accountId` is for a manual pick when detection failed. */
  async function setReader(source: OrgReaderSource, roleName?: string, accountId?: string): Promise<void> {
    const id = currentSession.value?.id
    if (!id) return
    const target = accountId ?? readerAccountId(source, settings.session(id).org ?? {})
    if (!target) {
      orgError.value = 'Detect the organization first, or pick the account by hand'
      return
    }
    const roles = accounts.value.find((a) => a.accountId === target)?.roles ?? []
    const role = roleName && roles.includes(roleName) ? roleName : defaultReaderRole(roles, settings.settings.global.defaultRoleName)
    if (!role) {
      orgError.value = 'You have no role on that account'
      return
    }
    settings.setOrgReader(id, { source, accountId: target, roleName: role })
    await refreshOrgPaths()
  }

  return {
    sessions,
    accounts,
    locked,
    loading,
    loginPending,
    accountsError,
    sessionsError,
    otherErrors,
    allSessions,
    accountsOf,
    showAllSessions,
    refreshAccounts,
    loadOtherAccounts,
    orgError,
    orgProgress,
    currentSession,
    init,
    loadSessions,
    selectSession,
    loadAccounts,
    signIn,
    discoverOrg,
    refreshOrgPaths,
    setReader,
  }
})
