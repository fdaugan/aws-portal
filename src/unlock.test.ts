import { describe, expect, it, vi } from 'vitest'
import { handleUnlock } from './unlock.ts'

const location = (pathname: string, hash = '') => ({ pathname, hash }) as Location

describe('handleUnlock', () => {
  it('sends the secret from the fragment and removes it from the address bar first', async () => {
    const order: string[] = []
    const hist = { replaceState: vi.fn(() => order.push('replace')) } as unknown as History
    const unlock = vi.fn(async () => {
      order.push('unlock')
    })
    await expect(handleUnlock(location('/unlock', '#abc'), hist, { unlock })).resolves.toBe('unlocked')
    expect(hist.replaceState).toHaveBeenCalledWith(null, '', '/')
    expect(unlock).toHaveBeenCalledWith('abc')
    expect(order).toEqual(['replace', 'unlock'])
  })

  it('does nothing on other pages', async () => {
    const unlock = vi.fn()
    await expect(handleUnlock(location('/'), {} as History, { unlock })).resolves.toBe('not-unlock-page')
    expect(unlock).not.toHaveBeenCalled()
  })

  it('reports a refused secret', async () => {
    const hist = { replaceState: vi.fn() } as unknown as History
    const unlock = vi.fn(async () => Promise.reject(new Error('LOCKED')))
    await expect(handleUnlock(location('/unlock', '#bad'), hist, { unlock })).resolves.toBe('failed')
  })
})
