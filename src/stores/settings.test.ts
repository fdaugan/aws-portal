import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RECOVERY_NOTICE_KEY,
  SETTINGS_KEY,
  createDefaultSettings,
  emptySession,
} from '../domain/settings-schema.ts'
import { useSettingsStore } from './settings.ts'

const S = 'https://acme.awsapps.com/start'
const stored = () => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null')

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})
afterEach(() => vi.restoreAllMocks())

describe('settings store', () => {
  it('tells the user when saved settings were unreadable, until dismissed', () => {
    localStorage.setItem(SETTINGS_KEY, '{oops')
    const store = useSettingsStore()
    expect(store.recovery?.reason).toBeTruthy()
    expect(store.recoveredText()).toBe('{oops')
    store.dismissRecovery()
    expect(store.recovery).toBeUndefined()
    expect(localStorage.getItem(RECOVERY_NOTICE_KEY)).toBeNull()
  })

  it('follows changes saved by another tab, so its next write does not undo them', async () => {
    const store = useSettingsStore()
    const fromOtherTab = createDefaultSettings()
    fromOtherTab.sessions[S] = { ...emptySession(), accounts: { '111111111111': { alias: 'From tab B' } } }
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY, newValue: JSON.stringify(fromOtherTab) }))
    expect(store.accountPrefs(S, '111111111111').alias).toBe('From tab B')
    store.toggleFavorite(S, '222222222222')
    await nextTick()
    expect(stored().sessions[S].accounts['111111111111']).toEqual({ alias: 'From tab B' })
    expect(stored().sessions[S].accounts['222222222222']).toEqual({ favorite: true })
  })

  it('ignores unreadable settings from another tab', () => {
    const store = useSettingsStore()
    store.updateAccount(S, '111111111111', { alias: 'Mine' })
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY, newValue: '{oops' }))
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY, newValue: null }))
    expect(store.accountPrefs(S, '111111111111').alias).toBe('Mine')
  })

  it('persists changes to localStorage', async () => {
    const store = useSettingsStore()
    store.updateAccount(S, '111111111111', { alias: 'X' })
    await nextTick()
    expect(stored().sessions[S].accounts['111111111111']).toEqual({ alias: 'X' })
  })

  it('says so when a change cannot be saved, and saves again once it can', async () => {
    const store = useSettingsStore()
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    store.updateAccount(S, '111111111111', { alias: 'X' })
    await nextTick()
    expect(store.saveFailed).toBe(true)
    full.mockRestore()
    store.retrySave()
    expect(store.saveFailed).toBe(false)
    expect(stored().sessions[S].accounts['111111111111']).toEqual({ alias: 'X' })
  })

  it('clears the warning on the next change that is saved', async () => {
    const store = useSettingsStore()
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    store.updateAccount(S, '111111111111', { alias: 'X' })
    await nextTick()
    full.mockRestore()
    store.updateAccount(S, '111111111111', { alias: 'Y' })
    await nextTick()
    expect(store.saveFailed).toBe(false)
    expect(stored().sessions[S].accounts['111111111111']).toEqual({ alias: 'Y' })
  })

  it('removes a preference set to undefined', async () => {
    const store = useSettingsStore()
    store.updateAccount(S, '1', { alias: 'X', color: '#f00' })
    store.updateAccount(S, '1', { alias: undefined })
    await nextTick()
    expect(stored().sessions[S].accounts['1']).toEqual({ color: '#f00' })
  })

  it('loads what a previous page stored', async () => {
    useSettingsStore().selectSession(S)
    await nextTick()
    setActivePinia(createPinia())
    expect(useSettingsStore().settings.selectedSessionId).toBe(S)
  })

  it('toggles favorites', () => {
    const store = useSettingsStore()
    store.toggleFavorite(S, '1')
    expect(store.accountPrefs(S, '1').favorite).toBe(true)
    store.toggleFavorite(S, '1')
    expect(store.accountPrefs(S, '1').favorite).toBeUndefined()
  })

  it('records opens', () => {
    const store = useSettingsStore()
    store.recordOpen(S, '1', 'Admin', new Date('2026-12-16T12:00:00Z'))
    expect(store.session(S).recents[0]).toEqual({ accountId: '1', roleName: 'Admin', at: '2026-12-16T12:00:00.000Z' })
  })

  it('round-trips export and import', async () => {
    const store = useSettingsStore()
    store.setGlobal({ defaultRoleName: 'Admin' })
    store.updateAccount(S, '1', { color: '#f00' })
    const exported = store.exportJson()
    store.setGlobal({ defaultRoleName: 'Other' })
    store.importJson(exported)
    await nextTick()
    expect(store.settings.global.defaultRoleName).toBe('Admin')
    expect(stored().global.defaultRoleName).toBe('Admin')
  })

  it('leaves settings unchanged when an import is rejected', () => {
    const store = useSettingsStore()
    store.setGlobal({ defaultRoleName: 'Admin' })
    expect(() => store.importJson('{"version":9}')).toThrow()
    expect(store.settings.global.defaultRoleName).toBe('Admin')
  })
})
