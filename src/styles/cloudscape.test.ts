import { describe, expect, it } from 'vitest'
import { cssDeclarations } from '../test-utils/mount.ts'
import css from './cloudscape.css?raw'

const rule = (selector: string) => cssDeclarations(css, selector)

describe('focus stays visible where Vuetify hides or clips it', () => {
  it('rings a focused checkbox or radio, whose own halo the styles remove', () => {
    expect(rule('.v-selection-control__input::before').display).toBe('none')
    expect(rule('.v-selection-control--focus-visible .v-selection-control__input').outline).toContain(
      'var(--v-theme-focus)',
    )
  })

  it('rings the track of a focused switch instead of its thumb', () => {
    expect(rule('.v-switch .v-selection-control--focus-visible .v-switch__track').outline).toContain(
      'var(--v-theme-focus)',
    )
    expect(rule('.v-switch .v-selection-control--focus-visible .v-selection-control__input').outline).toBe('none')
  })

  it('lets the ring of a focused sort segment show outside the segment', () => {
    expect(rule('.v-btn-group').overflow).toBe('visible')
  })

  it('draws focus inside a notice in the notice text color, the blue ring being invisible on it', () => {
    expect(rule('.aws-flash :focus-visible')['outline-color']).toBe('currentColor')
  })

  it('lets the copy feedback of the top navigation open below the bar', () => {
    expect(rule('.aws-top-nav .v-toolbar__content').overflow).toBe('visible')
    expect(rule('.aws-copy__popover--bottom').top).toBe('calc(100% + 8px)')
  })
})

describe('the console one-theme look', () => {
  it('uses the console font, Inter as the bundled stand-in', () => {
    expect(rule(':root')['--v-font-body']).toBe(
      `"Ember Modern Text UI", "Amazon Ember", "Inter Variable", Inter, "Helvetica Neue", Roboto, Arial, sans-serif`,
    )
    expect(rule(':root')['--v-font-heading']).toBe(rule(':root')['--v-font-body'])
  })

  it('draws one-theme shapes: 4 px controls, 2 px containers, pill badges', () => {
    expect(rule(':root')).toMatchObject({
      '--aws-radius-button': '4px',
      '--aws-radius-input': '4px',
      '--aws-radius-dropdown': '4px',
      '--aws-radius-container': '2px',
      '--aws-radius-alert': '2px',
      '--aws-radius-badge': '16px',
      '--aws-control-height': '30px',
    })
  })

  it('fills main buttons with the near-black button color, normal ones with a grey border', () => {
    expect(rule('.v-btn--variant-flat.bg-button-primary:hover')['background-color']).toContain(
      '--v-theme-button-primary-hover',
    )
    expect(rule('.v-btn--variant-outlined')).toMatchObject({
      border: '1px solid rgb(var(--v-theme-border-input))',
      color: 'rgb(var(--v-theme-button-normal-text))',
      background: 'rgb(var(--v-theme-button-normal-bg))',
    })
  })

  it('sets headings and buttons in weight 500', () => {
    for (const h of ['.aws-h1', '.aws-h2', '.aws-h3', '.aws-h4']) expect(rule(h)['font-weight'], h).toBe('500')
    expect(rule('.v-btn')['font-weight']).toBe('500')
  })

  it('marks the active segment with the segment colors', () => {
    expect(rule('.v-btn-group .v-btn.v-btn--active')).toMatchObject({
      background: 'rgb(var(--v-theme-segment-active)) !important',
      color: 'rgb(var(--v-theme-on-segment-active)) !important',
    })
  })

  it('marks alerts and flash messages with a 4 px status bar on a tinted background', () => {
    expect(rule('.v-alert--variant-outlined')['border-inline-start']).toBe('4px solid currentColor')
    expect(rule('.aws-flash')['border-inline-start']).toBe('4px solid')
    expect(rule('.aws-flash')['color']).toBe('rgb(var(--v-theme-on-surface))')
    expect(rule('.aws-flash--info')).toMatchObject({
      background: 'rgb(var(--v-theme-status-info-bg))',
      'border-color': 'rgb(var(--v-theme-info))',
    })
  })
})

describe('the toolbar', () => {
  it('keeps the breadcrumbs on one line, cutting long crumbs with an ellipsis', () => {
    expect(rule('.aws-toolbar .aws-breadcrumbs ol')['flex-wrap']).toBe('nowrap')
    expect(rule('.aws-breadcrumbs li')['min-width']).toBe('0')
    expect(rule('.aws-breadcrumbs a')).toMatchObject({ overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' })
  })

  it('fills the side-panel toggle with the open color while the panel is open', () => {
    expect(rule('.aws-toolbar .aws-toolbar__toggle--open')).toMatchObject({
      background: 'rgb(var(--v-theme-toggle-open))',
      color: 'rgb(var(--v-theme-on-toggle-open))',
    })
  })
})

describe('containers, cards, table and rows', () => {
  it('flattens containers to the one-theme shape: 12 px above the header, 8 px under it, a border in dark mode', () => {
    expect(rule('.aws-container')).toMatchObject({
      padding: 'var(--aws-space-s) var(--aws-space-l) var(--aws-space-l)',
      'border-radius': 'var(--aws-radius-container)',
      'box-shadow': 'var(--aws-shadow-container)',
    })
    expect(rule('.aws-container__header')['margin-bottom']).toBe('var(--aws-space-xs)')
    expect(rule('.v-theme--dark .aws-container').border).toBe('1px solid rgb(var(--v-theme-border-divider))')
  })

  it('divides table column headers like the console', () => {
    expect(rule('.aws-table th')).toMatchObject({ color: 'rgb(var(--v-theme-column-header))', 'font-weight': '500' })
    expect(rule('.aws-table th + th')['background-image']).toContain('--v-theme-border-divider')
  })

  it('keeps the account color visible on the flatter cards', () => {
    expect(rule('.aws-card--striped::before').background).toBe('var(--aws-card-stripe)')
    expect(rule('.aws-card')['border-radius']).toBe('var(--aws-radius-container)')
  })

  it('tightens table rows and account rows', () => {
    expect(rule('.aws-table td').padding).toBe('6px var(--aws-space-s)')
    expect(rule('.account-row').padding).toBe('var(--aws-space-xxs) var(--aws-space-xs) var(--aws-space-xxs) 0')
  })
})

describe('links', () => {
  it('underlines links at rest, since they are body-colored in the one-theme', () => {
    expect(rule('.aws-link')['text-decoration']).toBe('underline')
    expect(rule('.aws-link:hover').color).toBe('rgb(var(--v-theme-link-hover))')
  })
  it('leaves account names without underline: they read as links by their place and weight', () => {
    expect(rule('.aws-link.aws-link--account')['text-decoration']).toBe('none')
  })
})

describe('row icon buttons', () => {
  it('keeps the inline icon buttons of rows at 32 px, so rows stay compact', () => {
    for (const s of ['.aws-table .v-btn--icon', '.account-row .v-btn--icon']) {
      expect(rule(s), s).toMatchObject({ width: '32px', height: '32px' })
    }
  })
})

describe('review fixes', () => {
  it('leaves room inside the clipped toolbar breadcrumbs for the focus ring (2 px at 2 px offset)', () => {
    expect(rule('.aws-toolbar .aws-breadcrumbs ol')).toMatchObject({ overflow: 'hidden', padding: '4px', margin: '-4px' })
  })

  it('gives fields their own background, white on the grey page', () => {
    expect(rule('.v-field--variant-outlined').background).toBe('rgb(var(--v-theme-field))')
  })

  it('edges the active segment with the accent, its tint alone being too faint on white', () => {
    expect(rule('.v-btn-group .v-btn.v-btn--active')['box-shadow']).toBe('inset 0 0 0 1px rgb(var(--v-theme-primary))')
  })
})
