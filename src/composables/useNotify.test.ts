import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTICE_TIMEOUT_MS, createNotifier } from './useNotify.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('notices', () => {
  it('shows the newest first', () => {
    const n = createNotifier()
    n.notify('first')
    n.notify('second', 'error')
    expect(n.notices.value.map((x) => x.text)).toEqual(['second', 'first'])
  })

  it('treats a notice without a type as information', () => {
    const n = createNotifier()
    n.notify('hello')
    expect(n.notices.value[0]?.type).toBe('info')
  })

  it('closes success and information notices after the timeout, not before', () => {
    const n = createNotifier()
    n.notify('Settings imported', 'success')
    n.notify('fyi', 'info')
    vi.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1)
    expect(n.notices.value).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(n.notices.value).toHaveLength(0)
  })

  it('keeps errors and warnings until dismissed', () => {
    const n = createNotifier()
    n.notify('Pop-up blocked', 'error')
    n.notify('Careful', 'warning')
    vi.advanceTimersByTime(60_000)
    expect(n.notices.value.map((x) => x.type)).toEqual(['warning', 'error'])
  })

  it('dismisses only the chosen notice', () => {
    const n = createNotifier()
    const a = n.notify('a', 'error')
    const b = n.notify('b', 'error')
    expect(a).not.toBe(b)
    n.dismiss(a)
    expect(n.notices.value.map((x) => x.text)).toEqual(['b'])
  })
})
