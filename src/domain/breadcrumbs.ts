import type { SessionId } from '../../shared/api-types.ts'
import { NO_OU, type SessionRef } from './listing.ts'

/**
 * A crumb sets the filter to its session and OU when clicked (both undefined: no filter); the current one is not a
 * link. `ouSession` is set only in the all-sessions list.
 */
export interface Crumb {
  text: string
  ouNode: string | undefined
  ouSession?: SessionId
  current: boolean
}

export function breadcrumbTrail(
  sessionName: string | undefined,
  ouNode: string | undefined,
  all: { allSessions?: boolean; ouSession?: SessionRef } = {},
): Crumb[] {
  const crumbs: Omit<Crumb, 'current'>[] = [{ text: 'AWS Sessions', ouNode: undefined }]
  const scopeName = all.allSessions ? 'All sessions' : sessionName
  if (scopeName) crumbs.push({ text: scopeName, ouNode: undefined })
  crumbs.push({ text: 'Accounts', ouNode: undefined })
  const ouSession = all.allSessions ? all.ouSession : undefined
  if (ouSession) crumbs.push({ text: ouSession.name, ouNode: undefined, ouSession: ouSession.id })
  const withSession = ouSession ? { ouSession: ouSession.id } : {}
  if (ouNode === NO_OU) crumbs.push({ text: 'No OU', ouNode: NO_OU, ...withSession })
  else if (ouNode) {
    const parts = ouNode.split('/')
    parts.forEach((part, i) => crumbs.push({ text: part, ouNode: parts.slice(0, i + 1).join('/'), ...withSession }))
  }
  return crumbs.map((c, i) => ({ ...c, current: i === crumbs.length - 1 }))
}
