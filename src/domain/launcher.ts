import type { AccountView, RecentItem } from './listing.ts'

/** A result of the launcher: an account, with the role of a recent open (otherwise the one-click role applies). */
export interface LauncherItem {
  view: AccountView
  roleName?: string
}

const byName = (a: AccountView, b: AccountView) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })

/** How well one word matches a text: 0 the whole text, 1 its start, 2 the start of a word in it, 3 anywhere. */
function wordScore(text: string, word: string): number | undefined {
  const t = text.toLowerCase()
  if (t === word) return 0
  if (t.startsWith(word)) return 1
  const at = t.indexOf(word)
  if (at < 0) return undefined
  return /[^\p{L}\p{N}]/u.test(t[at - 1]!) ? 2 : 3
}

/** The best score of a word over the account's texts, the display name counting most; undefined when none matches. */
function viewScore(v: AccountView, word: string, withSession: boolean): number | undefined {
  const scores: number[] = []
  const add = (text: string | undefined, penalty: number, floor = 0) => {
    const score = text ? wordScore(text, word) : undefined
    if (score !== undefined) scores.push(Math.max(score + penalty, floor))
  }
  add(v.displayName, 0)
  if (v.account.accountName !== v.displayName) add(v.account.accountName, 1)
  add(v.account.accountId, 1, 2)
  add(v.ouPath, 1, 4)
  for (const tag of v.prefs.tags ?? []) add(tag, 1, 3)
  if (withSession) add(v.sessionName, 1, 4)
  return scores.length ? Math.min(...scores) : undefined
}

/**
 * The launcher's list. Without text: the recently opened, with their role, then the other favorites. With text: the
 * accounts matching every word, best first (name start, word start, anywhere), then most opened, then by name.
 */
export function launcherResults(
  views: AccountView[],
  recents: RecentItem[],
  query: string,
  opts: { withSession?: boolean; limit?: number } = {},
): LauncherItem[] {
  const limit = opts.limit ?? 50
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) {
    const key = (v: AccountView) => `${v.sessionId}/${v.account.accountId}`
    const recent = recents.map((r) => ({ view: r.view, roleName: r.roleName }))
    const seen = new Set(recent.map((r) => key(r.view)))
    const favorites = views.filter((v) => v.prefs.favorite && !seen.has(key(v))).sort(byName)
    return [...recent, ...favorites.map((view) => ({ view }))].slice(0, limit)
  }
  return views
    .flatMap((view) => {
      let total = 0
      for (const word of words) {
        const score = viewScore(view, word, !!opts.withSession)
        if (score === undefined) return []
        total += score
      }
      return [{ view, total }]
    })
    .sort((a, b) => a.total - b.total || (b.view.prefs.openCount ?? 0) - (a.view.prefs.openCount ?? 0) || byName(a.view, b.view))
    .slice(0, limit)
    .map(({ view }) => ({ view }))
}
