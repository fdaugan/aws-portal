import { describe, expect, it } from 'vitest'
import { resolveDestination, resolveOneClickRole } from './resolve.ts'

describe('resolveOneClickRole', () => {
  it('prefers the role last used on the account', () => {
    expect(resolveOneClickRole(['A', 'B'], { lastRole: 'B' }, 'A')).toBe('B')
  })
  it('falls back to the default role when the last role was revoked', () => {
    expect(resolveOneClickRole(['A'], { lastRole: 'Gone' }, 'A')).toBe('A')
  })
  it('asks for a choice when neither is granted and several roles exist', () => {
    expect(resolveOneClickRole(['A', 'B'], {}, 'C')).toBeUndefined()
    expect(resolveOneClickRole(['A', 'B'], {}, undefined)).toBeUndefined()
  })
  it('uses the only role granted', () => {
    expect(resolveOneClickRole(['Only'], {}, undefined)).toBe('Only')
  })
  it('returns undefined without any role', () => {
    expect(resolveOneClickRole([], { lastRole: 'X' }, 'X')).toBeUndefined()
  })
})

describe('resolveDestination', () => {
  const global = { logoutFirst: true, sortMode: 'name' as const, defaultRegion: 'us-east-1', defaultService: 'ec2' }
  it('takes the account region and falls back to the global service', () => {
    expect(resolveDestination({ defaultRegion: 'eu-west-3' }, global)).toEqual({ region: 'eu-west-3', service: 'ec2' })
  })
  it('takes the account service and falls back to the global region', () => {
    expect(resolveDestination({ defaultService: 's3' }, global)).toEqual({ region: 'us-east-1', service: 's3' })
  })
  it('returns nothing when nothing is set', () => {
    expect(resolveDestination({}, { logoutFirst: true, sortMode: 'name' })).toEqual({})
  })
})
