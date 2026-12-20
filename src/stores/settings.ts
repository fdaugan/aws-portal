import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { AccountWithRoles, OrgPaths, SessionId } from '../../shared/api-types.ts'
import { recordOpen as recordOpenIn } from '../domain/recents.ts'
import {
  SETTINGS_KEY,
  dismissRecoveryNotice,
  emptySession,
  loadSettings,
  migrate,
  parseImport,
  readRecoveryNotice,
  type AccountPrefs,
  type GlobalSettings,
  type OrgInfo,
  type OrgReader,
  type SessionSettings,
  type Settings,
} from '../domain/settings-schema.ts'

/** Every user setting, persisted to localStorage on each change. */
export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<Settings>(loadSettings(localStorage))
  /** Set when saved settings were unreadable and replaced by defaults; their text is kept under `recovery.key`. */
  const recovery = ref(readRecoveryNotice(localStorage))
  /** The last change could not be saved: browser storage full or unavailable. Cleared by the next save that works. */
  const saveFailed = ref(false)
  function save() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value))
      saveFailed.value = false
    } catch {
      saveFailed.value = true
    }
  }
  watch(settings, save, { deep: true })
  // Another tab saved: adopt its settings, or this tab's next save would overwrite them with a stale copy.
  window.addEventListener('storage', (event) => {
    if (event.key !== SETTINGS_KEY || event.newValue === null) return
    try {
      settings.value = migrate(JSON.parse(event.newValue))
    } catch {
      // Unreadable: keep this tab's settings.
    }
  })

  function session(id: SessionId): SessionSettings {
    return (settings.value.sessions[id] ??= emptySession())
  }

  function accountPrefs(id: SessionId, accountId: string): AccountPrefs {
    return settings.value.sessions[id]?.accounts[accountId] ?? {}
  }

  function selectSession(id: SessionId): void {
    settings.value.selectedSessionId = id
  }

  function setGlobal(patch: Partial<GlobalSettings>): void {
    Object.assign(settings.value.global, patch)
  }

  function updateAccount(id: SessionId, accountId: string, patch: Partial<AccountPrefs>): void {
    const prefs = (session(id).accounts[accountId] ??= {})
    for (const [key, value] of Object.entries(patch) as [keyof AccountPrefs, unknown][]) {
      if (value === undefined) delete prefs[key]
      else (prefs as Record<string, unknown>)[key] = value
    }
  }

  function toggleFavorite(id: SessionId, accountId: string): void {
    updateAccount(id, accountId, { favorite: accountPrefs(id, accountId).favorite ? undefined : true })
  }

  function recordOpen(id: SessionId, accountId: string, roleName: string, now = new Date()): void {
    recordOpenIn(session(id), accountId, roleName, now)
  }

  function setAccountsCache(id: SessionId, accounts: AccountWithRoles[], now = new Date()): void {
    session(id).accountsCache = { fetchedAt: now.toISOString(), accounts }
  }

  function setOrg(id: SessionId, org: OrgInfo): void {
    session(id).org = org
  }

  function setOrgReader(id: SessionId, reader: OrgReader): void {
    session(id).orgReader = reader
  }

  function setUserName(id: SessionId, userName: string): void {
    session(id).userName = userName
  }

  function setOrgPaths(id: SessionId, byAccount: OrgPaths, now = new Date()): void {
    session(id).orgPaths = { fetchedAt: now.toISOString(), byAccount }
  }

  function exportJson(): string {
    return JSON.stringify(settings.value, null, 2)
  }

  function importJson(text: string): void {
    settings.value = parseImport(text)
  }

  return {
    settings,
    session,
    accountPrefs,
    selectSession,
    setGlobal,
    updateAccount,
    toggleFavorite,
    setUserName,
    recordOpen,
    setAccountsCache,
    setOrg,
    setOrgReader,
    setOrgPaths,
    exportJson,
    importJson,
    saveFailed,
    retrySave: save,
    recovery,
    recoveredText: () => (recovery.value ? localStorage.getItem(recovery.value.key) ?? '' : ''),
    dismissRecovery: () => {
      dismissRecoveryNotice(localStorage)
      recovery.value = undefined
    },
  }
})
