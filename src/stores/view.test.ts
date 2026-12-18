import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NAVIGATION_KEY, useViewStore } from './view.ts'

/** A screen whose width can change: `resize(true)` makes it at least as wide as the breakpoint. */
function screen(wide: boolean) {
  const listeners: ((e: { matches: boolean }) => void)[] = []
  const query = { matches: wide, addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.push(fn) }
  vi.stubGlobal('matchMedia', () => query)
  return {
    resize(nowWide: boolean) {
      query.matches = nowWide
      for (const fn of listeners) fn({ matches: nowWide })
    },
  }
}

const store = () => {
  setActivePinia(createPinia())
  return useViewStore()
}

describe('view store navigation', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('starts expanded on a wide screen and closed on a narrow one', () => {
    screen(true)
    expect(store().navigationOpen).toBe(true)
    screen(false)
    expect(store().navigationOpen).toBe(false)
  })

  it('remembers a navigation collapsed on a wide screen', () => {
    screen(true)
    store().setNavigationOpen(false)
    expect(localStorage.getItem(NAVIGATION_KEY)).toBe('collapsed')
    expect(store().navigationOpen).toBe(false)
    store().setNavigationOpen(true)
    expect(store().navigationOpen).toBe(true)
  })

  it('does not take closing the overlay on a narrow screen as a choice to collapse', () => {
    screen(false)
    const view = store()
    view.setNavigationOpen(true)
    view.setNavigationOpen(false)
    expect(localStorage.getItem(NAVIGATION_KEY)).toBeNull()
  })

  it('closes on narrowing and restores the remembered choice on widening', () => {
    const s = screen(true)
    const view = store()
    expect(view.wide).toBe(true)
    s.resize(false)
    expect([view.wide, view.navigationOpen]).toEqual([false, false])
    s.resize(true)
    expect(view.navigationOpen).toBe(true)
    view.setNavigationOpen(false)
    s.resize(false)
    s.resize(true)
    expect(view.navigationOpen).toBe(false)
  })
})
