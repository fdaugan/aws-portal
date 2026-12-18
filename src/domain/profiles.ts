import type { ConfigProfile, SessionInfo } from '../../shared/api-types.ts'
import { isRegionName } from '../../shared/regions.ts'
import type { AccountView } from './listing.ts'

/** `<display name>.<role>`, lower case, accents dropped, other characters than [a-z0-9] turned into dashes. */
export function profileName(displayName: string, roleName: string): string {
  const slug = (text: string) =>
    text
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  return `${slug(displayName) || 'account'}.${slug(roleName) || 'role'}`
}

/** A `[profile …]` section of the AWS config for one role, ending with a newline. */
export function profileBlock(p: { name: string; session: SessionInfo; accountId: string; roleName: string; region?: string }): string {
  const lines = [`[profile ${p.name}]`]
  if (p.session.ssoSession) lines.push(`sso_session = ${p.session.ssoSession}`)
  else lines.push(`sso_start_url = ${p.session.startUrl}`, `sso_region = ${p.session.ssoRegion}`)
  lines.push(`sso_account_id = ${p.accountId}`, `sso_role_name = ${p.roleName}`)
  if (isRegionName(p.region)) lines.push(`region = ${p.region}`) // settings can come from an imported file
  return `${lines.join('\n')}\n`
}

export interface ProfilePlan {
  view: AccountView
  roleName: string
  name: string
  /** A profile of the config for the same account and role: nothing to add. */
  existing?: string
  /** The section to add, when there is no such profile. */
  block?: string
}

/**
 * What to add to the config for each account and role. A profile already there is named instead; a new name never
 * repeats one of the config or of the list (a repeated section stops every aws command), and gets -2, -3… instead.
 */
export function planProfiles(
  items: { view: AccountView; roleName: string }[],
  sessions: SessionInfo[],
  existing: ConfigProfile[],
  regionOf: (view: AccountView) => string | undefined,
): ProfilePlan[] {
  const taken = new Set(existing.map((p) => p.name))
  return items.flatMap(({ view, roleName }): ProfilePlan[] => {
    const session = sessions.find((s) => s.id === view.sessionId)
    if (!session) return []
    const same = existing.find(
      (p) => p.accountId === view.account.accountId && p.roleName === roleName && (!p.sessionId || p.sessionId === view.sessionId),
    )
    if (same) return [{ view, roleName, name: same.name, existing: same.name }]
    const base = profileName(view.displayName, roleName)
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`
    taken.add(name)
    const region = regionOf(view)
    const block = profileBlock({ name, session, accountId: view.account.accountId, roleName, ...(region ? { region } : {}) })
    return [{ view, roleName, name, block }]
  })
}
