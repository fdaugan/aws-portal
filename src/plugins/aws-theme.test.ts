import { describe, expect, it } from 'vitest'
import { awsThemes } from './aws-theme.ts'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!)
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('awsThemes', () => {
  it('uses the console one-theme colors in light mode', () => {
    expect(awsThemes.light.dark).toBe(false)
    expect(awsThemes.light.colors).toMatchObject({
      background: '#f9f9f9',
      'on-background': '#201e1b',
      surface: '#ffffff',
      'on-surface': '#201e1b',
      primary: '#295eff',
      'on-primary': '#ffffff',
      error: '#db0000',
      info: '#295eff',
      success: '#00802f',
      warning: '#855900',
      heading: '#161512',
      'text-body-secondary': '#6f6b63',
      'text-muted': '#6f6b63',
      link: '#201e1b',
      'link-hover': '#295eff',
      interactive: '#4c4942',
      'interactive-hover': '#161512',
      'border-input': '#949088',
      'border-divider': '#e3e1de',
      'border-divider-secondary': '#eeedeb',
      'button-hover-bg': '#f8f8f7',
      'item-hover-bg': '#f3f3f1',
      'item-selected-bg': '#f5f7ff',
      'status-info-bg': '#f5f7ff',
      'status-success-bg': '#effff1',
      'status-warning-bg': '#fffde5',
      'status-error-bg': '#fff5f5',
      'top-nav': '#f9f9f9',
      'on-top-nav': '#161512',
      focus: '#295eff',
      'badge-grey': '#6f6b63',
      'button-normal-bg': '#f9f9f9',
      'button-normal-text': '#3e3b35',
      'button-primary': '#262420',
      'button-primary-hover': '#3e3b35',
      'on-button-primary': '#f9f9f9',
      'toggle-open': '#5c7fff',
      'on-toggle-open': '#ffffff',
      'column-header': '#4c4942',
      'segment-active': '#f5f7ff',
      'on-segment-active': '#1b1a17',
    })
  })

  it('uses the console one-theme colors in dark mode', () => {
    expect(awsThemes.dark.dark).toBe(true)
    expect(awsThemes.dark.colors).toMatchObject({
      background: '#100f0d',
      'on-background': '#bab7b0',
      surface: '#161512',
      'on-surface': '#bab7b0',
      primary: '#7598ff',
      'on-primary': '#161512',
      error: '#ff7a7a',
      info: '#94afff',
      success: '#aeffa8',
      warning: '#fbd332',
      heading: '#eeedeb',
      'text-body-secondary': '#aca9a2',
      'text-muted': '#aca9a2',
      link: '#cbc9c3',
      'link-hover': '#7598ff',
      interactive: '#e3e1de',
      'interactive-hover': '#f9f9f9',
      'border-input': '#6f6b63',
      'border-divider': '#2f2d28',
      'border-divider-secondary': '#262420',
      'button-hover-bg': '#262420',
      'item-hover-bg': '#1b1a17',
      'item-selected-bg': '#100f0d',
      'status-info-bg': '#000833',
      'status-success-bg': '#001401',
      'status-warning-bg': '#191100',
      'status-error-bg': '#1f0000',
      'top-nav': '#100f0d',
      'on-top-nav': '#eeedeb',
      focus: '#5c7fff',
      'badge-grey': '#6f6b63',
      'button-normal-bg': '#201e1b',
      'button-normal-text': '#cbc9c3',
      'button-primary': '#e3e1de',
      'button-primary-hover': '#f3f3f1',
      'on-button-primary': '#161512',
      'toggle-open': '#7598ff',
      'on-toggle-open': '#161512',
      'column-header': '#bab7b0',
      'segment-active': '#7598ff',
      'on-segment-active': '#161512',
    })
  })

  it.each(['light', 'dark'] as const)('keeps the Cloudscape text pairs readable in %s mode', (mode) => {
    const c = awsThemes[mode].colors as Record<string, string>
    const pairs: [string, string][] = [
      ['heading', 'background'],
      ['text-body-secondary', 'background'],
      ['text-muted', 'background'],
      ['link', 'background'],
      ['link-hover', 'button-hover-bg'],
      ['interactive', 'background'],
      ['text-muted', 'item-hover-bg'],
      ['warning', 'status-warning-bg'],
      ['error', 'status-error-bg'],
      ['success', 'status-success-bg'],
      ['info', 'status-info-bg'],
      ['on-top-nav', 'top-nav'],
      ['on-background', 'background'],
      ['button-normal-text', 'button-normal-bg'],
      ['on-button-primary', 'button-primary'],
      ['on-button-primary', 'button-primary-hover'],
      ['column-header', 'background'],
      ['on-segment-active', 'segment-active'],
      ['on-surface', 'field'],
      ['text-muted', 'field'],
    ]
    for (const [text, bg] of pairs) {
      expect(c[text], text).toBeDefined()
      expect(contrast(c[text]!, c[bg]!), `${text} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast('#ffffff', c['badge-grey']!), 'white on badge-grey').toBeGreaterThanOrEqual(4.5)
  })

  it('edges the faint light active segment with an accent that stands out from its tint (3:1)', () => {
    const c = awsThemes.light.colors
    expect(contrast(c.primary, c['segment-active'])).toBeGreaterThanOrEqual(3)
  })

  it('gives fields the console input background: white in light mode, near-black in dark', () => {
    expect(awsThemes.light.colors.field).toBe('#ffffff')
    expect(awsThemes.dark.colors.field).toBe('#100f0d')
  })

  it.each(['light', 'dark'] as const)('keeps controls and the open panel toggle visible in %s mode (3:1)', (mode) => {
    const c = awsThemes[mode].colors as Record<string, string>
    const pairs: [string, string][] = [
      ['on-toggle-open', 'toggle-open'],
      ['border-input', 'background'],
      ['border-input', 'surface'],
      ['primary', 'surface'], // the accent edge of the active segment, against the group
    ]
    for (const [fg, bg] of pairs) {
      expect(c[fg], fg).toBeDefined()
      expect(contrast(c[fg]!, c[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3)
    }
  })

  it.each(['light', 'dark'] as const)('keeps text readable on its background in %s mode', (mode) => {
    const c = awsThemes[mode].colors
    for (const name of ['background', 'surface', 'primary', 'secondary', 'surface-variant'] as const) {
      expect(contrast(c[name], c[`on-${name}`]), name).toBeGreaterThanOrEqual(4.5)
    }
    for (const status of ['primary', 'error', 'success', 'warning', 'info'] as const) {
      expect(contrast(c[status], c.surface), `${status} text on surface`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
