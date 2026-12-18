import type { AccountWithRoles, OrgPaths, SessionId } from '../../shared/api-types.ts'
import { cleanLinks, type AccountLink } from './links.ts'
import { isRegionName } from '../../shared/regions.ts'
import { normalizeTags } from './tags.ts'

export const SETTINGS_VERSION = 1
export const SETTINGS_KEY = 'aws-sessions:settings'
export const CORRUPT_BACKUP_KEY = 'aws-sessions:settings:corrupt'
export const MAX_RECENTS = 20
/**
 * Verified against AWS on 2026-12-16: a federated sign-in into another account while a console session is
 * open fails with "You must first log out before logging into a different AWS account" (HTTP 400). Signing
 * out first avoids that, but also signs out the console tabs already open, so it is opt-in.
 */
export const DEFAULT_LOGOUT_FIRST = false

export type SortMode = 'name' | 'id' | 'usage'
const SORT_MODES: readonly SortMode[] = ['name', 'id', 'usage']
/** The console's "visual mode": the browser's light or dark preference, or a fixed one. */
export type VisualMode = 'system' | 'light' | 'dark'
const VISUAL_MODES: readonly VisualMode[] = ['system', 'light', 'dark']
export type OrgReaderSource = 'management' | 'delegatedIdentityCenter'

export interface GlobalSettings {
  defaultRoleName?: string
  defaultRegion?: string
  defaultService?: string
  logoutFirst: boolean
  sortMode: SortMode
  visualMode?: VisualMode
  /** The list covers every session; the selected session still drives the top bar's status and Settings. */
  allSessions?: boolean
}

export interface AccountPrefs {
  alias?: string
  color?: string
  icon?: string
  defaultRegion?: string
  defaultService?: string
  ouPathOverride?: string
  favorite?: boolean
  /** The user's own labels, to filter on. */
  tags?: string[]
  /** Console pages saved on the account. */
  links?: AccountLink[]
  lastRole?: string
  openCount?: number
  lastOpenedAt?: string
}

export interface RecentEntry {
  accountId: string
  roleName: string
  at: string
}

export interface OrgInfo {
  managementAccountId?: string
  delegatedIdentityCenterAccountId?: string
  delegatedDetected?: boolean
  delegatedError?: string
  detectedAt?: string
}

export interface OrgReader {
  source: OrgReaderSource
  accountId: string
  roleName: string
}

export interface SessionSettings {
  org?: OrgInfo
  orgReader?: OrgReader
  orgPaths?: { fetchedAt: string; byAccount: OrgPaths }
  accountsCache?: { fetchedAt: string; accounts: AccountWithRoles[] }
  accounts: Record<string, AccountPrefs>
  recents: RecentEntry[]
  /** The Identity Center user last seen for this session, shown until it is read again. */
  userName?: string
}

export interface Settings {
  version: 1
  selectedSessionId?: SessionId
  global: GlobalSettings
  sessions: Record<SessionId, SessionSettings>
}

export class SettingsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SettingsError'
  }
}

export function createDefaultSettings(): Settings {
  return { version: 1, global: { logoutFirst: DEFAULT_LOGOUT_FIRST, sortMode: 'name' }, sessions: {} }
}

export function emptySession(): SessionSettings {
  return { accounts: {}, recents: [] }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Account settings as stored, with their tags (only text, no repeats) and links cleaned; an account must be an object. */
function cleanAccounts(accounts: Record<string, unknown>): Record<string, AccountPrefs> {
  return Object.fromEntries(
    Object.entries(accounts)
      .filter(([, prefs]) => isObject(prefs))
      .map(([id, raw]) => {
        const { tags, links, defaultRegion, ...prefs } = raw as Omit<AccountPrefs, 'tags' | 'links' | 'defaultRegion'> & {
          tags?: unknown
          links?: unknown
          defaultRegion?: unknown
        }
        const cleanTags = Array.isArray(tags) ? normalizeTags(tags) : []
        const cleanedLinks = cleanLinks(links)
        return [
          id,
          {
            ...prefs,
            ...(isRegionName(defaultRegion) ? { defaultRegion } : {}),
            ...(cleanTags.length ? { tags: cleanTags } : {}),
            ...(cleanedLinks.length ? { links: cleanedLinks } : {}),
          },
        ]
      }),
  )
}

/** Validate a stored or imported document and bring it to the current version. */
export function migrate(raw: unknown): Settings {
  if (!isObject(raw)) throw new SettingsError('Not an AWS Sessions settings file')
  if (typeof raw.version !== 'number') throw new SettingsError('Not an AWS Sessions settings file')
  if (raw.version > SETTINGS_VERSION) {
    throw new SettingsError(`These settings come from a newer version (${raw.version}) of AWS Sessions`)
  }
  const global = isObject(raw.global) ? raw.global : {}
  const sessions = isObject(raw.sessions) ? raw.sessions : {}
  const result: Settings = {
    ...(raw as object),
    version: 1,
    global: {
      ...(global as Partial<GlobalSettings>),
      logoutFirst: typeof global.logoutFirst === 'boolean' ? global.logoutFirst : DEFAULT_LOGOUT_FIRST,
      sortMode: SORT_MODES.includes(global.sortMode as SortMode) ? (global.sortMode as SortMode) : 'name',
      visualMode: VISUAL_MODES.includes(global.visualMode as VisualMode) ? (global.visualMode as VisualMode) : undefined,
      allSessions: typeof global.allSessions === 'boolean' ? global.allSessions : undefined,
      // A region name or nothing: it ends up in console addresses and in CLI profile text.
      defaultRegion: isRegionName(global.defaultRegion) ? global.defaultRegion : undefined,
    },
    sessions: Object.fromEntries(
      Object.entries(sessions)
        .filter(([, s]) => isObject(s))
        .map(([id, s]) => {
          const session = s as Partial<SessionSettings>
          return [
            id,
            {
              ...session,
              accounts: isObject(session.accounts) ? cleanAccounts(session.accounts) : {},
              recents: Array.isArray(session.recents) ? session.recents : [],
            } as SessionSettings,
          ]
        }),
    ),
  }
  return result
}

/** Set when unreadable settings were put aside, until the user dismisses the notice. */
export const RECOVERY_NOTICE_KEY = 'aws-sessions:settings:recovered'

export interface RecoveryNotice {
  /** Storage key of the backup of the unreadable document. */
  key: string
  reason: string
}

/**
 * Never throws. Unusable storage is kept under its own backup key (an earlier backup is never overwritten), a notice
 * is left for the user, and the app starts from saved defaults so a reload does not back up the same text again.
 */
export function loadSettings(storage: Storage, now: Date = new Date()): Settings {
  const text = storage.getItem(SETTINGS_KEY)
  if (text === null) return createDefaultSettings()
  try {
    return migrate(JSON.parse(text))
  } catch (e) {
    const notice: RecoveryNotice = { key: `${CORRUPT_BACKUP_KEY}:${now.toISOString()}`, reason: (e as Error).message }
    const defaults = createDefaultSettings()
    storage.setItem(notice.key, text)
    storage.setItem(RECOVERY_NOTICE_KEY, JSON.stringify(notice))
    storage.setItem(SETTINGS_KEY, JSON.stringify(defaults))
    return defaults
  }
}

export function readRecoveryNotice(storage: Storage): RecoveryNotice | undefined {
  try {
    const notice = JSON.parse(storage.getItem(RECOVERY_NOTICE_KEY) ?? 'null') as RecoveryNotice | null
    return notice && typeof notice.key === 'string' && storage.getItem(notice.key) !== null ? notice : undefined
  } catch {
    return undefined
  }
}

export function dismissRecoveryNotice(storage: Storage): void {
  storage.removeItem(RECOVERY_NOTICE_KEY)
}

export function parseImport(text: string): Settings {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new SettingsError('Not a valid JSON file')
  }
  return migrate(raw)
}
