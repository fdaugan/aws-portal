import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COPIED_MS, useCopyFeedback } from './useCopyFeedback.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useCopyFeedback', () => {
  it('says "copied", then goes back to idle', async () => {
    const write = vi.fn(async () => {})
    const c = useCopyFeedback(write)
    await c.copy('export AWS_ACCESS_KEY_ID=…')
    expect(write).toHaveBeenCalledWith('export AWS_ACCESS_KEY_ID=…')
    expect(c.state.value).toBe('copied')
    vi.advanceTimersByTime(COPIED_MS - 1)
    expect(c.state.value).toBe('copied')
    vi.advanceTimersByTime(1)
    expect(c.state.value).toBe('idle')
  })

  it('says when the clipboard refused the copy', async () => {
    const c = useCopyFeedback(async () => {
      throw new Error('denied')
    })
    await c.copy('x')
    expect(c.state.value).toBe('failed')
    vi.advanceTimersByTime(COPIED_MS)
    expect(c.state.value).toBe('idle')
  })

  it('restarts the timer on a second copy', async () => {
    const c = useCopyFeedback(async () => {})
    await c.copy('a')
    vi.advanceTimersByTime(1500)
    await c.copy('b')
    vi.advanceTimersByTime(1500)
    expect(c.state.value).toBe('copied')
    vi.advanceTimersByTime(500)
    expect(c.state.value).toBe('idle')
  })
})
