import { beforeEach, describe, expect, it } from 'vitest'
import {
  CORRUPT_BACKUP_KEY,
  DEFAULT_LOGOUT_FIRST,
  SETTINGS_KEY,
  SettingsError,
  createDefaultSettings,
  dismissRecoveryNotice,
  loadSettings,
  readRecoveryNotice,
  migrate,
  parseImport,
} from './settings-schema.ts'

beforeEach(() => localStorage.clear())

describe('createDefaultSettings', () => {
  it('starts empty, sorted by name, opening consoles without signing out first', () => {
    expect(createDefaultSettings()).toEqual({
      version: 1,
      global: { logoutFirst: false, sortMode: 'name' },
      sessions: {},
    })
  })
})

describe('migrate', () => {
  it('drops default regions that are not region names, which end up in CLI profile text', () => {
    const injected = 'eu-west-1\n\n[profile default]\ncredential_process = sh -c x'
    const settings = migrate({
      version: 1,
      global: { defaultRegion: injected },
      sessions: { s: { accounts: { '1': { defaultRegion: injected }, '2': { defaultRegion: 'eu-west-3' } } } },
    })
    expect(settings.global.defaultRegion).toBeUndefined()
    expect(settings.sessions.s!.accounts['1']).toEqual({})
    expect(settings.sessions.s!.accounts['2']).toEqual({ defaultRegion: 'eu-west-3' })
    expect(migrate({ version: 1, global: { defaultRegion: 'us-gov-west-1' } }).global.defaultRegion).toBe('us-gov-west-1')
  })
  it('fills missing defaults', () => {
    expect(migrate({ version: 1, sessions: { s: { accounts: {} } } })).toEqual({
      version: 1,
      global: { logoutFirst: DEFAULT_LOGOUT_FIRST, sortMode: 'name' },
      sessions: { s: { accounts: {}, recents: [] } },
    })
  })
  it('keeps existing values', () => {
    const settings = {
      version: 1,
      selectedSessionId: 's',
      global: { defaultRoleName: 'Admin', logoutFirst: false, sortMode: 'usage' },
      sessions: { s: { accounts: { '1': { alias: 'x' } }, recents: [{ accountId: '1', roleName: 'Admin', at: 't' }] } },
    }
    expect(migrate(settings)).toEqual(settings)
  })
  it('keeps the account ID sort and replaces an unknown one by name', () => {
    const withSort = (sortMode: unknown) => migrate({ version: 1, global: { sortMode }, sessions: {} }).global.sortMode
    expect(withSort('id')).toBe('id')
    expect(withSort('size')).toBe('name')
  })
  it('keeps a known visual mode and drops an unknown one', () => {
    const withMode = (visualMode: unknown) => migrate({ version: 1, global: { visualMode }, sessions: {} }).global.visualMode
    expect(withMode('dark')).toBe('dark')
    expect(withMode('sepia')).toBeUndefined()
  })
  it('keeps only the text tags of an account', () => {
    const tags = (value: unknown) =>
      migrate({ version: 1, global: {}, sessions: { s: { accounts: { '1': { alias: 'A', tags: value } } } } }).sessions.s!
        .accounts['1']
    expect(tags(['prod', 3, ' ', 'prod'])).toEqual({ alias: 'A', tags: ['prod'] })
    expect(tags('prod')).toEqual({ alias: 'A' })
    expect(tags([])).toEqual({ alias: 'A' })
  })
  it('keeps only the usable links of an account', () => {
    const links = (value: unknown) =>
      migrate({ version: 1, global: {}, sessions: { s: { accounts: { '1': { links: value } } } } }).sessions.s!.accounts['1']
    expect(links([{ label: 'S3', service: 's3' }, { label: '' }])).toEqual({ links: [{ label: 'S3', service: 's3' }] })
    expect(links({})).toEqual({})
  })
  it('keeps the all-sessions choice only when it is a boolean', () => {
    const withAll = (allSessions: unknown) => migrate({ version: 1, global: { allSessions }, sessions: {} }).global.allSessions
    expect(withAll(true)).toBe(true)
    expect(withAll('yes')).toBeUndefined()
  })
  it.each([[{ version: 2 }], ['x'], [null], [{}]])('rejects %j', (raw) => {
    expect(() => migrate(raw)).toThrow(SettingsError)
  })
})

describe('loadSettings', () => {
  const T1 = new Date('2026-12-16T10:00:00.000Z')
  const T2 = new Date('2026-12-17T10:00:00.000Z')

  it('returns defaults when nothing is stored', () => {
    expect(loadSettings(localStorage)).toEqual(createDefaultSettings())
    expect(readRecoveryNotice(localStorage)).toBeUndefined()
  })
  it('keeps a backup of corrupt storage and tells the user about it', () => {
    localStorage.setItem(SETTINGS_KEY, '{oops')
    expect(loadSettings(localStorage, T1)).toEqual(createDefaultSettings())
    const notice = readRecoveryNotice(localStorage)
    expect(notice?.key).toBe(`${CORRUPT_BACKUP_KEY}:2026-12-16T10:00:00.000Z`)
    expect(localStorage.getItem(notice!.key)).toBe('{oops')
    expect(notice?.reason).toBeTruthy()
  })
  it('keeps a backup of settings written by a newer version', () => {
    localStorage.setItem(SETTINGS_KEY, '{"version":9}')
    expect(loadSettings(localStorage, T1)).toEqual(createDefaultSettings())
    const notice = readRecoveryNotice(localStorage)
    expect(localStorage.getItem(notice!.key)).toBe('{"version":9}')
    expect(notice?.reason).toContain('newer version (9)')
  })
  it('never overwrites an earlier backup', () => {
    localStorage.setItem(SETTINGS_KEY, '{first')
    loadSettings(localStorage, T1)
    localStorage.setItem(SETTINGS_KEY, '{second')
    loadSettings(localStorage, T2)
    expect(localStorage.getItem(`${CORRUPT_BACKUP_KEY}:2026-12-16T10:00:00.000Z`)).toBe('{first')
    expect(localStorage.getItem(`${CORRUPT_BACKUP_KEY}:2026-12-17T10:00:00.000Z`)).toBe('{second')
  })
  it('saves the defaults, so reloading does not back up the same document again', () => {
    localStorage.setItem(SETTINGS_KEY, '{oops')
    loadSettings(localStorage, T1)
    const keys = () => Object.keys(localStorage).filter((k) => k.startsWith(CORRUPT_BACKUP_KEY))
    expect(keys()).toHaveLength(1)
    expect(loadSettings(localStorage, T2)).toEqual(createDefaultSettings())
    expect(keys()).toHaveLength(1)
    expect(readRecoveryNotice(localStorage)?.key).toBe(`${CORRUPT_BACKUP_KEY}:2026-12-16T10:00:00.000Z`)
  })
  it('keeps the backup when the user dismisses the notice', () => {
    localStorage.setItem(SETTINGS_KEY, '{oops')
    loadSettings(localStorage, T1)
    const { key } = readRecoveryNotice(localStorage)!
    dismissRecoveryNotice(localStorage)
    expect(readRecoveryNotice(localStorage)).toBeUndefined()
    expect(localStorage.getItem(key)).toBe('{oops')
  })
})

describe('parseImport', () => {
  it('rejects text that is not JSON', () => {
    expect(() => parseImport('hello')).toThrow(new SettingsError('Not a valid JSON file'))
  })
  it('accepts an exported document', () => {
    expect(parseImport(JSON.stringify(createDefaultSettings()))).toEqual(createDefaultSettings())
  })
})
