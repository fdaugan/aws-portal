import type { AccountWithRoles, RoleRef } from '../../shared/api-types.ts'
import type { OrgInfo, OrgReader, OrgReaderSource, SessionSettings } from './settings-schema.ts'

export const MAX_DISCOVERY_CANDIDATES = 5

const byName = (a: AccountWithRoles, b: AccountWithRoles) =>
  a.accountName.localeCompare(b.accountName, undefined, { sensitivity: 'base' })

/**
 * Account/role pairs to try `DescribeOrganization` with: the most recent open, then accounts holding
 * the default role, then any account's first role. One per account, at most 5.
 */
export function discoveryCandidates(
  s: SessionSettings,
  accounts: AccountWithRoles[],
  defaultRoleName?: string,
): RoleRef[] {
  const candidates: RoleRef[] = []
  const used = new Set<string>()
  const add = (accountId: string, roleName: string) => {
    if (candidates.length >= MAX_DISCOVERY_CANDIDATES || used.has(accountId)) return
    used.add(accountId)
    candidates.push({ accountId, roleName })
  }
  const recent = s.recents[0]
  if (recent && accounts.some((a) => a.accountId === recent.accountId && a.roles.includes(recent.roleName))) {
    add(recent.accountId, recent.roleName)
  }
  const sorted = [...accounts].sort(byName)
  if (defaultRoleName) {
    for (const a of sorted) if (a.roles.includes(defaultRoleName)) add(a.accountId, defaultRoleName)
  }
  for (const a of sorted) if (a.roles[0]) add(a.accountId, a.roles[0])
  return candidates
}

export function defaultReaderRole(roles: string[], defaultRoleName?: string): string | undefined {
  return defaultRoleName && roles.includes(defaultRoleName) ? defaultRoleName : roles[0]
}

export function readerAccountId(source: OrgReaderSource, org: OrgInfo): string | undefined {
  return source === 'delegatedIdentityCenter'
    ? org.delegatedIdentityCenterAccountId ?? org.managementAccountId
    : org.managementAccountId
}

/** The account list for a manual pick stays offered until some account reads the organization. */
export function needsManualReaderPick(reader: OrgReader | undefined): boolean {
  return !reader
}
