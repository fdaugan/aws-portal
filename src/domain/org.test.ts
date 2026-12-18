import { describe, expect, it } from 'vitest'
import type { AccountWithRoles } from '../../shared/api-types.ts'
import { defaultReaderRole, discoveryCandidates, needsManualReaderPick, readerAccountId } from './org.ts'
import { emptySession } from './settings-schema.ts'

const account = (accountId: string, accountName: string, roles: string[]): AccountWithRoles => ({
  accountId,
  accountName,
  roles,
})

describe('discoveryCandidates', () => {
  const accounts = [
    account('1', 'delta', ['ReadOnly']),
    account('2', 'alpha', ['Admin', 'ReadOnly']),
    account('3', 'charlie', ['Admin']),
    account('4', 'bravo', ['Billing']),
    account('5', 'echo', ['Admin']),
    account('6', 'foxtrot', ['Admin']),
  ]

  it('starts with the most recent account and role, then the default role by name, at most 5', () => {
    const s = { ...emptySession(), recents: [{ accountId: '1', roleName: 'ReadOnly', at: 't' }] }
    expect(discoveryCandidates(s, accounts, 'Admin')).toEqual([
      { accountId: '1', roleName: 'ReadOnly' },
      { accountId: '2', roleName: 'Admin' },
      { accountId: '3', roleName: 'Admin' },
      { accountId: '5', roleName: 'Admin' },
      { accountId: '6', roleName: 'Admin' },
    ])
  })

  it('skips a recent for a removed account and fills with first roles', () => {
    const s = { ...emptySession(), recents: [{ accountId: 'gone', roleName: 'Admin', at: 't' }] }
    expect(discoveryCandidates(s, accounts.slice(0, 4), 'Admin')).toEqual([
      { accountId: '2', roleName: 'Admin' },
      { accountId: '3', roleName: 'Admin' },
      { accountId: '4', roleName: 'Billing' },
      { accountId: '1', roleName: 'ReadOnly' },
    ])
  })
})

describe('defaultReaderRole', () => {
  it('prefers the default role, else the first one', () => {
    expect(defaultReaderRole(['ReadOnly', 'Admin'], 'Admin')).toBe('Admin')
    expect(defaultReaderRole(['ReadOnly'], 'Admin')).toBe('ReadOnly')
    expect(defaultReaderRole([], 'Admin')).toBeUndefined()
  })
})

describe('readerAccountId', () => {
  const org = { managementAccountId: '1', delegatedIdentityCenterAccountId: '2' }
  it('picks the account for the chosen source', () => {
    expect(readerAccountId('delegatedIdentityCenter', org)).toBe('2')
    expect(readerAccountId('management', org)).toBe('1')
  })
  it('falls back to the management account when no delegated account is known', () => {
    expect(readerAccountId('delegatedIdentityCenter', { managementAccountId: '1' })).toBe('1')
  })
})

describe('needsManualReaderPick', () => {
  it('offers the manual pick while no account can read the organization', () => {
    // Also when the management account was found but holds no role: both radios point at it, so only a manual pick
    // can choose another account.
    expect(needsManualReaderPick(undefined)).toBe(true)
  })
  it('hides it once a reader is set', () => {
    expect(needsManualReaderPick({ source: 'management', accountId: '1', roleName: 'Admin' })).toBe(false)
  })
})
