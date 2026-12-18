import { MAX_RECENTS, type SessionSettings } from './settings-schema.ts'

/** Remember an opened console: last role, usage count and the recent list (newest first, unique pairs). */
export function recordOpen(s: SessionSettings, accountId: string, roleName: string, now: Date): void {
  const at = now.toISOString()
  const prefs = (s.accounts[accountId] ??= {})
  prefs.lastRole = roleName
  prefs.openCount = (prefs.openCount ?? 0) + 1
  prefs.lastOpenedAt = at
  s.recents = [
    { accountId, roleName, at },
    ...s.recents.filter((r) => r.accountId !== accountId || r.roleName !== roleName),
  ].slice(0, MAX_RECENTS)
}
