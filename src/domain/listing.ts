import type { AccountWithRoles, SessionId } from '../../shared/api-types.ts'
import type { AccountPrefs, SessionSettings, SortMode } from './settings-schema.ts'

export { normalizeTags } from './tags.ts'

export const NO_OU = '__no_ou__'

export interface SessionRef {
  id: SessionId
  name: string
}

export interface AccountView {
  account: AccountWithRoles
  prefs: AccountPrefs
  displayName: string
  ouPath?: string
  /** The session the account was listed through: its roles and settings belong to that session. */
  sessionId: SessionId
  sessionName: string
}

export interface RecentItem {
  view: AccountView
  roleName: string
  at: string
}

export interface OuNode {
  id: string // full path, or NO_OU
  name: string
  count: number
  children: OuNode[]
}

export interface ListFilter {
  query: string
  ouNode?: string
  /** Only the accounts of this session; `ouNode` is then an OU of that session. */
  ouSession?: SessionId
  /** The list covers every session: the session name matches too. */
  withSession?: boolean
  /** Only the accounts with this tag (any case). */
  tag?: string
}

const byName = (a: AccountView, b: AccountView) =>
  a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })

/** A manual override always wins over the path read from AWS Organizations. */
export function effectiveOuPath(accountId: string, s: SessionSettings): string | undefined {
  return s.accounts[accountId]?.ouPathOverride || s.orgPaths?.byAccount[accountId]
}

export function buildAccountViews(accounts: AccountWithRoles[], s: SessionSettings, owner: SessionRef): AccountView[] {
  return accounts.map((account) => {
    const prefs = s.accounts[account.accountId] ?? {}
    return {
      account,
      prefs,
      displayName: prefs.alias || account.accountName,
      ouPath: effectiveOuPath(account.accountId, s),
      sessionId: owner.id,
      sessionName: owner.name,
    }
  })
}

export function sortViews(views: AccountView[], mode: SortMode): AccountView[] {
  const sorted = [...views]
  if (mode === 'usage') {
    return sorted.sort((a, b) => (b.prefs.openCount ?? 0) - (a.prefs.openCount ?? 0) || byName(a, b))
  }
  // Account IDs are 12 digits, leading zeros included, so text order is numeric order.
  if (mode === 'id') return sorted.sort((a, b) => a.account.accountId.localeCompare(b.account.accountId, 'en'))
  return sorted.sort(byName)
}

export function matchesFilter(v: AccountView, f: ListFilter): boolean {
  if (f.ouSession !== undefined && v.sessionId !== f.ouSession) return false
  if (f.tag !== undefined && !hasTag(v, f.tag)) return false
  if (f.ouNode === NO_OU) {
    if (v.ouPath) return false
  } else if (f.ouNode) {
    if (!v.ouPath || (v.ouPath !== f.ouNode && !v.ouPath.startsWith(`${f.ouNode}/`))) return false
  }
  const q = f.query.trim().toLowerCase()
  if (!q) return true
  const fields = [v.displayName, v.account.accountName, v.account.accountId, v.ouPath ?? '', ...(v.prefs.tags ?? [])]
  if (f.withSession) fields.push(v.sessionName)
  return fields.some((field) => field.toLowerCase().includes(q))
}

export function buildOuTree(views: AccountView[]): OuNode[] {
  const roots: OuNode[] = []
  let withoutPath = 0
  for (const v of views) {
    if (!v.ouPath) {
      withoutPath++
      continue
    }
    let level = roots
    let path = ''
    for (const name of v.ouPath.split('/')) {
      path = path ? `${path}/${name}` : name
      let node = level.find((n) => n.id === path)
      if (!node) {
        node = { id: path, name, count: 0, children: [] }
        level.push(node)
      }
      node.count++
      level = node.children
    }
  }
  const sortTree = (nodes: OuNode[]): OuNode[] =>
    nodes
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((n) => ({ ...n, children: sortTree(n.children) }))
  const tree = sortTree(roots)
  if (withoutPath) tree.push({ id: NO_OU, name: 'No OU', count: withoutPath, children: [] })
  return tree
}

const hasTag = (v: AccountView, tag: string) => (v.prefs.tags ?? []).some((t) => t.toLowerCase() === tag.toLowerCase())

/** Each tag used, spelled as first met, with its number of accounts, by name. */
export function tagCounts(views: AccountView[]): { tag: string; count: number }[] {
  const byKey = new Map<string, { tag: string; count: number }>()
  for (const v of views) {
    for (const tag of v.prefs.tags ?? []) {
      const entry = byKey.get(tag.toLowerCase())
      if (entry) entry.count++
      else byKey.set(tag.toLowerCase(), { tag, count: 1 })
    }
  }
  return [...byKey.values()].sort((a, b) => a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' }))
}

export function favoriteViews(views: AccountView[]): AccountView[] {
  return views.filter((v) => v.prefs.favorite).sort(byName)
}

export function recentItems(s: SessionSettings, views: AccountView[]): RecentItem[] {
  const byId = new Map(views.map((v) => [v.account.accountId, v]))
  return s.recents.flatMap((r) => {
    const view = byId.get(r.accountId)
    return view && view.account.roles.includes(r.roleName) ? [{ view, roleName: r.roleName, at: r.at }] : []
  })
}

/** Tree node id of a session (`ouNode` undefined) or of one of its OUs, when the tree covers every session. */
export function treeNodeId(sessionId: SessionId, ouNode?: string): string {
  return JSON.stringify([sessionId, ouNode ?? null])
}

/** The session and OU of an id made by `treeNodeId`; undefined for any other id, such as an OU path. */
export function parseTreeNodeId(id: string): { sessionId: SessionId; ouNode?: string } | undefined {
  if (!id.startsWith('[')) return undefined
  try {
    const value: unknown = JSON.parse(id)
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string') return undefined
    if (typeof value[1] === 'string') return { sessionId: value[0], ouNode: value[1] }
    return value[1] === null ? { sessionId: value[0] } : undefined
  } catch {
    return undefined
  }
}

/** One node per session with accounts, holding that session's OU tree. */
export function buildSessionsTree(groups: { session: SessionRef; views: AccountView[] }[]): OuNode[] {
  const withIds = (sessionId: SessionId, nodes: OuNode[]): OuNode[] =>
    nodes.map((n) => ({ ...n, id: treeNodeId(sessionId, n.id), children: withIds(sessionId, n.children) }))
  return groups
    .filter((g) => g.views.length)
    .map(({ session, views }) => ({
      id: treeNodeId(session.id),
      name: session.name,
      count: views.length,
      children: withIds(session.id, buildOuTree(views)),
    }))
}

/** The recently opened of several sessions, newest first. */
export function mergeRecents(lists: RecentItem[][], max: number): RecentItem[] {
  if (lists.length === 1) return lists[0]!.slice(0, max) // already newest first
  return lists
    .flat()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, max)
}
