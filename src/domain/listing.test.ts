import { describe, expect, it } from 'vitest'
import type { AccountWithRoles } from '../../shared/api-types.ts'
import {
  NO_OU,
  buildAccountViews,
  buildOuTree,
  effectiveOuPath,
  buildSessionsTree,
  favoriteViews,
  matchesFilter,
  mergeRecents,
  parseTreeNodeId,
  recentItems,
  normalizeTags,
  sortViews,
  tagCounts,
  treeNodeId,
} from './listing.ts'
import { emptySession, type SessionSettings } from './settings-schema.ts'

const account = (accountId: string, accountName: string): AccountWithRoles => ({ accountId, accountName, roles: ['Admin'] })

function session(patch: Partial<SessionSettings> = {}): SessionSettings {
  return { ...emptySession(), ...patch }
}
const ACME = { id: 'https://acme.awsapps.com/start', name: 'acme' }
const LEGACY = { id: 'https://legacy.awsapps.com/start', name: 'legacy-corp' }

describe('buildAccountViews', () => {
  it('uses the alias as display name and the override as OU path', () => {
    const s = session({
      accounts: { '1': { alias: 'Prod', ouPathOverride: 'Root/Custom' } },
      orgPaths: { fetchedAt: 't', byAccount: { '1': 'Root/Prod', '2': 'Root/Dev' } },
    })
    const views = buildAccountViews([account('1', 'prod-acct'), account('2', 'dev-acct')], s, ACME)
    expect(views.map((v) => [v.displayName, v.ouPath])).toEqual([
      ['Prod', 'Root/Custom'],
      ['dev-acct', 'Root/Dev'],
    ])
    expect(effectiveOuPath('3', s)).toBeUndefined()
  })
})

describe('sortViews', () => {
  const s = session({ accounts: { a: { openCount: 1 }, b: { openCount: 5 }, c: { openCount: 5 } } })
  const views = buildAccountViews([account('c', 'Gamma'), account('a', 'alpha'), account('b', 'beta')], s, ACME)

  it('sorts by name, ignoring case', () => {
    expect(sortViews(views, 'name').map((v) => v.displayName)).toEqual(['alpha', 'beta', 'Gamma'])
  })
  it('sorts by usage, then name', () => {
    expect(sortViews(views, 'usage').map((v) => v.displayName)).toEqual(['beta', 'Gamma', 'alpha'])
  })
  it('sorts by account ID, leading zeros first', () => {
    const byId = buildAccountViews(
      [account('210987654321', 'a'), account('012345678901', 'b'), account('123456789012', 'c')],
      session(), ACME)
    expect(sortViews(byId, 'id').map((v) => v.account.accountId)).toEqual(['012345678901', '123456789012', '210987654321'])
  })
})

describe('matchesFilter', () => {
  const s = session({
    accounts: { '123456789012': { alias: 'Payments' } },
    orgPaths: {
      fetchedAt: 't',
      byAccount: { '123456789012': 'Root/Prod/Data', '210987654321': 'Root/Production', '333333333333': 'Root/Prod' },
    },
  })
  const [data, production, prod, none] = buildAccountViews(
    [
      account('123456789012', 'pay-acct'),
      account('210987654321', 'other'),
      account('333333333333', 'prod-root'),
      account('444444444444', 'lonely'),
    ],
    s, ACME)

  it('matches the query against account id, OU path and alias, ignoring case', () => {
    expect(matchesFilter(data, { query: '9012' })).toBe(true)
    expect(matchesFilter(data, { query: 'prod/data' })).toBe(true)
    expect(matchesFilter(data, { query: 'PAYMENTS' })).toBe(true)
    expect(matchesFilter(data, { query: 'pay-acct' })).toBe(true)
    expect(matchesFilter(production, { query: 'prod/data' })).toBe(false)
  })
  it('selects an OU subtree on path boundaries', () => {
    const f = { query: '', ouNode: 'Root/Prod' }
    expect([data, production, prod, none].map((v) => matchesFilter(v, f))).toEqual([true, false, true, false])
  })
  it('selects accounts without OU path', () => {
    expect([data, none].map((v) => matchesFilter(v, { query: '', ouNode: NO_OU }))).toEqual([false, true])
  })
})

describe('buildOuTree', () => {
  it('nests paths with subtree counts and puts "No OU" last', () => {
    const s = session({
      orgPaths: { fetchedAt: 't', byAccount: { '1': 'Root', '2': 'Root/Prod', '3': 'Root/Prod/Data' } },
    })
    const views = buildAccountViews([account('1', 'a'), account('2', 'b'), account('3', 'c'), account('4', 'd')], s, ACME)
    expect(buildOuTree(views)).toEqual([
      {
        id: 'Root',
        name: 'Root',
        count: 3,
        children: [
          {
            id: 'Root/Prod',
            name: 'Prod',
            count: 2,
            children: [{ id: 'Root/Prod/Data', name: 'Data', count: 1, children: [] }],
          },
        ],
      },
      { id: NO_OU, name: 'No OU', count: 1, children: [] },
    ])
  })

  it('sorts children by name and omits "No OU" when every account has a path', () => {
    const s = session({ orgPaths: { fetchedAt: 't', byAccount: { '1': 'Root/Sandbox', '2': 'Root/Dev' } } })
    const tree = buildOuTree(buildAccountViews([account('1', 'a'), account('2', 'b')], s, ACME))
    expect(tree.map((n) => n.id)).toEqual(['Root'])
    expect(tree[0].children.map((n) => n.name)).toEqual(['Dev', 'Sandbox'])
  })
})

describe('favorites and recents', () => {
  const s = session({
    accounts: { '1': { favorite: true }, gone: { favorite: true }, '2': { favorite: true, alias: 'Aardvark' } },
    recents: [
      { accountId: 'gone', roleName: 'Admin', at: 't3' },
      { accountId: '1', roleName: 'Admin', at: 't2' },
    ],
  })
  const views = buildAccountViews([account('1', 'beta'), account('2', 'zeta')], s, ACME)

  it('lists favorites present in the account list, by name', () => {
    expect(favoriteViews(views).map((v) => v.displayName)).toEqual(['Aardvark', 'beta'])
  })
  it('drops recents whose account is no longer listed', () => {
    expect(recentItems(s, views).map((r) => [r.view.account.accountId, r.roleName, r.at])).toEqual([['1', 'Admin', 't2']])
  })
  it('drops recents whose role is no longer granted', () => {
    const revoked = { ...s, recents: [{ accountId: '1', roleName: 'Removed', at: 't1' }] }
    expect(recentItems(revoked, views)).toEqual([])
  })
})

describe('every session at once', () => {
  const acme = buildAccountViews(
    [account('1', 'billing'), account('2', 'web')],
    session({ orgPaths: { fetchedAt: 't', byAccount: { '1': 'Root/Prod' } } }),
    ACME,
  )
  const legacy = buildAccountViews([account('9', 'old')], session(), LEGACY)

  it('tells each account its session', () => {
    expect(acme[0]).toMatchObject({ sessionId: ACME.id, sessionName: 'acme' })
    expect(legacy[0]).toMatchObject({ sessionId: LEGACY.id, sessionName: 'legacy-corp' })
  })

  it('matches the session name only when the list covers every session', () => {
    expect(matchesFilter(legacy[0]!, { query: 'legacy' })).toBe(false)
    expect(matchesFilter(legacy[0]!, { query: 'legacy', withSession: true })).toBe(true)
  })

  it('narrows to one session, and to an OU of that session', () => {
    expect([...acme, ...legacy].map((v) => matchesFilter(v, { query: '', ouSession: ACME.id }))).toEqual([true, true, false])
    expect([...acme, ...legacy].map((v) => matchesFilter(v, { query: '', ouSession: ACME.id, ouNode: 'Root' }))).toEqual([
      true,
      false,
      false,
    ])
  })

  it('starts the tree with one node per session, over its own OU tree', () => {
    const tree = buildSessionsTree([
      { session: ACME, views: acme },
      { session: LEGACY, views: legacy },
      { session: { id: 'https://empty/start', name: 'empty' }, views: [] },
    ])
    expect(tree.map((n) => [n.name, n.count])).toEqual([
      ['acme', 2],
      ['legacy-corp', 1],
    ])
    expect(parseTreeNodeId(tree[0]!.id)).toEqual({ sessionId: ACME.id })
    const [root, noOu] = tree[0]!.children
    expect(parseTreeNodeId(root!.id)).toEqual({ sessionId: ACME.id, ouNode: 'Root' })
    expect(parseTreeNodeId(root!.children[0]!.id)).toEqual({ sessionId: ACME.id, ouNode: 'Root/Prod' })
    expect(parseTreeNodeId(noOu!.id)).toEqual({ sessionId: ACME.id, ouNode: NO_OU })
  })

  it('reads back only the node ids it makes, whatever the session id holds', () => {
    const odd = 'https://x/start#"a",/b'
    expect(parseTreeNodeId(treeNodeId(odd, 'Root/A'))).toEqual({ sessionId: odd, ouNode: 'Root/A' })
    expect(parseTreeNodeId('Root/Prod')).toBeUndefined()
    expect(parseTreeNodeId('[1,2]')).toBeUndefined()
  })

  it('merges the recently opened of every session, newest first, up to the limit', () => {
    const a = [{ view: acme[0]!, roleName: 'Admin', at: '2026-12-18T10:00:00.000Z' }]
    const b = [
      { view: legacy[0]!, roleName: 'Admin', at: '2026-12-18T11:00:00.000Z' },
      { view: legacy[0]!, roleName: 'Read', at: '2026-12-18T09:00:00.000Z' },
    ]
    expect(mergeRecents([a, b], 2).map((r) => [r.view.sessionName, r.roleName])).toEqual([
      ['legacy-corp', 'Admin'],
      ['acme', 'Admin'],
    ])
  })
})

describe('tags', () => {
  const s = session({
    accounts: { '1': { tags: ['prod', 'Payments'] }, '2': { tags: ['Prod'] }, '3': {} },
  })
  const [one, two, three] = buildAccountViews([account('1', 'a'), account('2', 'b'), account('3', 'c')], s, ACME)

  it('filters on one tag, ignoring case', () => {
    expect([one, two, three].map((v) => matchesFilter(v!, { query: '', tag: 'PROD' }))).toEqual([true, true, false])
  })

  it('matches the query against tags', () => {
    expect([one, two, three].map((v) => matchesFilter(v!, { query: 'paym' }))).toEqual([true, false, false])
  })

  it('counts the accounts of each tag, merging spellings, by name', () => {
    expect(tagCounts([one!, two!, three!])).toEqual([
      { tag: 'Payments', count: 1 },
      { tag: 'prod', count: 2 },
    ])
  })

  it('trims tags, drops empty ones and repeats, and keeps the order typed', () => {
    expect(normalizeTags([' prod ', '', 'Payments', 'PROD', 'x'.repeat(41)])).toEqual(['prod', 'Payments'])
  })
})
