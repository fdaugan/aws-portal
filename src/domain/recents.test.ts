import { describe, expect, it } from 'vitest'
import { recordOpen } from './recents.ts'
import { emptySession } from './settings-schema.ts'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 16, 12, minute))

describe('recordOpen', () => {
  it('remembers the role and counts the open', () => {
    const s = emptySession()
    recordOpen(s, '111111111111', 'Admin', at(0))
    expect(s.accounts['111111111111']).toEqual({ lastRole: 'Admin', openCount: 1, lastOpenedAt: '2026-12-16T12:00:00.000Z' })
    expect(s.recents).toEqual([{ accountId: '111111111111', roleName: 'Admin', at: '2026-12-16T12:00:00.000Z' }])
  })

  it('moves a reopened pair to the front without duplicating it', () => {
    const s = emptySession()
    recordOpen(s, '1', 'Admin', at(0))
    recordOpen(s, '2', 'Admin', at(1))
    recordOpen(s, '1', 'Admin', at(2))
    expect(s.recents.map((r) => r.accountId)).toEqual(['1', '2'])
    expect(s.accounts['1'].openCount).toBe(2)
  })

  it('keeps the same account with different roles as separate entries', () => {
    const s = emptySession()
    recordOpen(s, '1', 'Admin', at(0))
    recordOpen(s, '1', 'ReadOnly', at(1))
    expect(s.recents.map((r) => r.roleName)).toEqual(['ReadOnly', 'Admin'])
    expect(s.accounts['1'].lastRole).toBe('ReadOnly')
  })

  it('keeps the 20 most recent entries', () => {
    const s = emptySession()
    for (let i = 0; i < 21; i++) recordOpen(s, String(i), 'Admin', at(i))
    expect(s.recents).toHaveLength(20)
    expect(s.recents[0].accountId).toBe('20')
    expect(s.recents[19].accountId).toBe('1')
  })
})
