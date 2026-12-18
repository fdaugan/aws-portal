import type { AccountPrefs, GlobalSettings } from './settings-schema.ts'

/**
 * Role used by a one-click open: the last role used on the account, else the global default role,
 * else the only role granted. Undefined means the user has to choose.
 */
export function resolveOneClickRole(roles: string[], prefs: AccountPrefs, defaultRoleName?: string): string | undefined {
  if (prefs.lastRole && roles.includes(prefs.lastRole)) return prefs.lastRole
  if (defaultRoleName && roles.includes(defaultRoleName)) return defaultRoleName
  if (roles.length === 1) return roles[0]
  return undefined
}

/** Account defaults first; each of region and service falls back to the global default on its own. */
export function resolveDestination(prefs: AccountPrefs, global: GlobalSettings): { region?: string; service?: string } {
  const region = prefs.defaultRegion || global.defaultRegion
  const service = prefs.defaultService || global.defaultService
  return { ...(region ? { region } : {}), ...(service ? { service } : {}) }
}
