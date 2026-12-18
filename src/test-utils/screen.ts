import { vi } from 'vitest'

/**
 * Stubs the APIs that Vuetify's layout and overlays read but happy-dom lacks or fixes:
 * the width media query of the side navigation, the window width, and visualViewport.
 */
export function stubScreen(wide: boolean): void {
  const width = wide ? 1440 : 1024
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: wide,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }))
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('visualViewport', {
    width, height: 900, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
    addEventListener() {}, removeEventListener() {},
  })
}
