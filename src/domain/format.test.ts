import { describe, expect, it } from 'vitest'
import { formatRelative, formatRemaining } from './format.ts'

const now = new Date('2026-12-16T12:00:00Z')

describe('formatRemaining', () => {
  it('shows hours and minutes left', () => {
    expect(formatRemaining('2026-12-16T17:12:30Z', now)).toBe('5h12')
    expect(formatRemaining('2026-12-16T12:07:00Z', now)).toBe('0h07')
  })
  it('shows 0h00 once expired', () => {
    expect(formatRemaining('2026-12-16T11:00:00Z', now)).toBe('0h00')
  })
})

describe('formatRelative', () => {
  it.each([
    ['2026-12-16T11:59:40Z', 'just now'],
    ['2026-12-16T11:50:00Z', '10 min ago'],
    ['2026-12-16T09:00:00Z', '3 h ago'],
    ['2026-12-14T12:00:00Z', '2 d ago'],
  ])('formats %s as %s', (at, expected) => {
    expect(formatRelative(at, now)).toBe(expected)
  })
})
