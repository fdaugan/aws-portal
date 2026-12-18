import { describe, expect, it } from 'vitest'
import type { AccountWithRoles } from '../../shared/api-types.ts'
import { launcherResults } from './launcher.ts'
import { buildAccountViews, type RecentItem } from './listing.ts'
import { emptySession, type SessionSettings } from './settings-schema.ts'

const account = (accountId: string, accountName: string): AccountWithRoles => ({ accountId, accountName, roles: ['Admin'] })
const ACME = { id: 'https://acme/start', name: 'acme' }
const s: SessionSettings = {
  ...emptySession(),
  accounts: {
    '111111111111': { alias: 'Payments prod', tags: ['pci'], openCount: 1 },
    '222222222222': { openCount: 9 },
    '333333333333': { favorite: true },
  },
  orgPaths: { fetchedAt: 't', byAccount: { '111111111111': 'Root/Prod', '222222222222': 'Root/Prod', '333333333333': 'Root/Dev' } },
}
const views = buildAccountViews(
  [account('111111111111', 'pay-prod'), account('222222222222', 'prod-api'), account('333333333333', 'sandbox'), account('444444444444', 'reproduce')],
  s,
  ACME,
)
const names = (items: { view: { displayName: string } }[]) => items.map((i) => i.view.displayName)

describe('launcherResults', () => {
  it('ranks name starts first, then word starts, then text anywhere, usage breaking ties', () => {
    expect(names(launcherResults(views, [], 'prod'))).toEqual(['prod-api', 'Payments prod', 'reproduce'])
  })

  it('needs every word to match somewhere: name, account ID, OU path or tag', () => {
    expect(names(launcherResults(views, [], 'pay pci'))).toEqual(['Payments prod'])
    expect(names(launcherResults(views, [], 'dev 3333'))).toEqual(['sandbox'])
    expect(names(launcherResults(views, [], 'prod zzz'))).toEqual([])
  })

  it('matches the session name only when asked to', () => {
    expect(launcherResults(views, [], 'acme')).toEqual([])
    expect(launcherResults(views, [], 'acme', { withSession: true })).toHaveLength(4)
  })

  it('without text, lists the recently opened with their role, then the other favorites', () => {
    const recents: RecentItem[] = [{ view: views[1]!, roleName: 'Admin', at: '2026-12-18T10:00:00Z' }]
    const items = launcherResults(views, recents, '  ')
    expect(items.map((i) => [i.view.displayName, i.roleName])).toEqual([
      ['prod-api', 'Admin'],
      ['sandbox', undefined],
    ])
  })

  it('stops at the limit', () => {
    expect(launcherResults(views, [], '1', { limit: 1 })).toHaveLength(1)
  })
})
