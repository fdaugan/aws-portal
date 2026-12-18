import { describe, expect, it } from 'vitest'
import { breadcrumbTrail } from './breadcrumbs.ts'
import { NO_OU } from './listing.ts'

describe('breadcrumbTrail', () => {
  it('ends on Accounts when nothing is filtered', () => {
    expect(breadcrumbTrail('acme', undefined)).toEqual([
      { text: 'AWS Sessions', ouNode: undefined, current: false },
      { text: 'acme', ouNode: undefined, current: false },
      { text: 'Accounts', ouNode: undefined, current: true },
    ])
  })
  it('skips the session crumb without a session', () => {
    expect(breadcrumbTrail(undefined, undefined).map((c) => c.text)).toEqual(['AWS Sessions', 'Accounts'])
  })
  it('adds one crumb per OU level, each widening the filter to its level', () => {
    const trail = breadcrumbTrail('acme', 'Root/Prod/Data')
    expect(trail.slice(3)).toEqual([
      { text: 'Root', ouNode: 'Root', current: false },
      { text: 'Prod', ouNode: 'Root/Prod', current: false },
      { text: 'Data', ouNode: 'Root/Prod/Data', current: true },
    ])
    expect(trail.filter((c) => c.current)).toHaveLength(1)
  })
  it('in the all-sessions list, names it, then the session and the OU filtered on', () => {
    const acme = { id: 'https://acme/start', name: 'acme' }
    const trail = breadcrumbTrail(undefined, 'Root/Prod', { allSessions: true, ouSession: acme })
    expect(trail.map((c) => [c.text, c.ouSession, c.ouNode, c.current])).toEqual([
      ['AWS Sessions', undefined, undefined, false],
      ['All sessions', undefined, undefined, false],
      ['Accounts', undefined, undefined, false],
      ['acme', acme.id, undefined, false],
      ['Root', acme.id, 'Root', false],
      ['Prod', acme.id, 'Root/Prod', true],
    ])
    expect(breadcrumbTrail('acme', undefined, { allSessions: true }).map((c) => c.text)).toEqual([
      'AWS Sessions',
      'All sessions',
      'Accounts',
    ])
  })
  it('names the accounts without an OU', () => {
    expect(breadcrumbTrail('acme', NO_OU).at(-1)).toEqual({ text: 'No OU', ouNode: NO_OU, current: true })
  })
})
