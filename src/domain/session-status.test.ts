import { describe, expect, it } from 'vitest'
import { EXPIRES_SOON_MS, nextStatusCheck, sessionStatus, sessionStatusHint } from './session-status.ts'

const now = new Date('2026-12-16T12:00:00Z')
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000).toISOString()

describe('sessionStatus', () => {
  it('reports a session that was never signed in', () => {
    expect(sessionStatus({ status: 'missing' }, now)).toEqual({ type: 'error', text: 'Not signed in' })
  })
  it('reports an expired session', () => {
    expect(sessionStatus({ status: 'expired', expiresAt: inMinutes(-5) }, now)).toEqual({
      type: 'warning',
      text: 'Expired',
    })
  })
  it('shows the time left of a valid session', () => {
    expect(sessionStatus({ status: 'valid', expiresAt: inMinutes(192) }, now)).toEqual({
      type: 'success',
      text: 'Valid · 3h12',
    })
  })
  it('warns when less than half an hour is left', () => {
    expect(EXPIRES_SOON_MS).toBe(30 * 60_000)
    expect(sessionStatus({ status: 'valid', expiresAt: inMinutes(12) }, now)).toEqual({
      type: 'warning',
      text: 'Expires in 12 min',
    })
  })
  it('still calls exactly half an hour valid', () => {
    expect(sessionStatus({ status: 'valid', expiresAt: inMinutes(30) }, now)).toEqual({
      type: 'success',
      text: 'Valid · 0h30',
    })
  })
  it('says valid when the expiry is unknown', () => {
    expect(sessionStatus({ status: 'valid' }, now)).toEqual({ type: 'success', text: 'Valid' })
  })
  it('says only valid for a sign-in that renews itself, however close its access token is to expiring', () => {
    for (const minutes of [192, 12, 0]) {
      expect(sessionStatus({ status: 'valid', expiresAt: inMinutes(minutes), renewable: true }, now)).toEqual({
        type: 'success',
        text: 'Valid',
      })
    }
  })
})

describe('nextStatusCheck', () => {
  const MIN = 60_000
  it('checks again 4 minutes before the access token expires, once the server renews it', () => {
    expect(nextStatusCheck({ status: 'valid', expiresAt: inMinutes(20), renewable: true }, now)).toBe(16 * MIN)
    expect(nextStatusCheck({ status: 'valid', expiresAt: inMinutes(20), renewable: false }, now)).toBe(16 * MIN)
  })
  it('checks again just after the expiry when that moment has passed', () => {
    expect(nextStatusCheck({ status: 'valid', expiresAt: inMinutes(2), renewable: true }, now)).toBe(2 * MIN + 5000)
  })
  it('checks at least once a day, as timers cannot wait much longer than 24 days', () => {
    expect(nextStatusCheck({ status: 'valid', expiresAt: inMinutes(60 * 24 * 40), renewable: false }, now)).toBe(24 * 60 * MIN)
  })
  it('does not check again without a valid token with a future expiry', () => {
    expect(nextStatusCheck({ status: 'valid' }, now)).toBeUndefined()
    expect(nextStatusCheck({ status: 'valid', expiresAt: inMinutes(-1) }, now)).toBeUndefined()
    expect(nextStatusCheck({ status: 'expired', expiresAt: inMinutes(-5) }, now)).toBeUndefined()
    expect(nextStatusCheck({ status: 'missing' }, now)).toBeUndefined()
  })
})

describe('sessionStatusHint', () => {
  const at = (m: number) => new Date(now.getTime() + m * 60_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  it('explains that a renewable access token renews itself', () => {
    const hint = sessionStatusHint({ status: 'valid', expiresAt: inMinutes(22), renewable: true }, now)
    expect(hint).toContain(`expires in 22 min, at ${at(22)}`)
    expect(hint).toContain('renewed automatically')
    expect(hint).toContain('IAM Identity Center session')
  })
  it('gives hours and minutes when far away', () => {
    expect(sessionStatusHint({ status: 'valid', expiresAt: inMinutes(192), renewable: true }, now)).toContain(
      `expires in 3h12, at ${at(192)}`,
    )
  })
  it('says when a sign-in cannot renew itself', () => {
    const hint = sessionStatusHint({ status: 'valid', expiresAt: inMinutes(22), renewable: false }, now)
    expect(hint).toContain('cannot be renewed automatically')
    expect(hint).toContain('sign in again')
  })
  it('asks to sign in again when expired', () => {
    expect(sessionStatusHint({ status: 'expired', expiresAt: inMinutes(-5), renewable: true }, now)).toContain('Sign in again')
  })
  it('explains a missing sign-in', () => {
    expect(sessionStatusHint({ status: 'missing' }, now)).toContain('No AWS CLI sign-in')
  })
})
