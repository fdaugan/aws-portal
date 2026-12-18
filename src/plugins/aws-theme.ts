/**
 * Light and dark themes from the AWS console's current look: Cloudscape's "one-theme" (class awsui-one-theme),
 * as its design tokens resolve on a console page saved on 2026-12-17 (the CodeBuild project list). Values are
 * copied, not imported: the app needs only these colors. One exception: the saved page resolves the dark
 * warning text to #001a99, unreadable on its own background; dark mode keeps the previous #fbd332.
 *
 * `primary` is the accent (links on hover, focus, switches, radios, progress); main buttons use `button-primary`.
 */
const light = {
  background: '#f9f9f9', // color-background-layout-main
  'on-background': '#201e1b', // color-text-body-default
  surface: '#ffffff', // color-background-container-content
  'on-surface': '#201e1b',
  'surface-bright': '#ffffff',
  'surface-light': '#f3f3f1', // color-background-dropdown-item-hover
  'surface-variant': '#4c4942',
  'on-surface-variant': '#ffffff',
  primary: '#295eff', // color-text-accent
  'on-primary': '#ffffff',
  secondary: '#6f6b63',
  'on-secondary': '#ffffff',
  error: '#db0000', // color-text-status-error
  info: '#295eff', // color-text-status-info
  success: '#00802f', // color-text-status-success
  warning: '#855900', // color-text-status-warning
  // Colors the console-like styles use (src/styles/cloudscape.css), as rgb(var(--v-theme-<name>)).
  heading: '#161512', // color-text-heading-default
  'text-body-secondary': '#6f6b63', // color-text-body-secondary
  'text-muted': '#6f6b63', // color-text-counter, color-text-label
  link: '#201e1b', // color-text-link-default (underlined)
  'link-hover': '#295eff', // color-text-link-hover
  interactive: '#4c4942', // color-text-interactive-default
  'interactive-hover': '#161512', // color-text-interactive-hover
  'border-input': '#949088', // color-border-input-default
  'border-divider': '#e3e1de', // color-border-divider-default
  'border-divider-secondary': '#eeedeb', // color-border-divider-secondary
  'button-hover-bg': '#f8f8f7', // color-background-button-normal-hover
  'item-hover-bg': '#f3f3f1', // color-background-dropdown-item-hover
  'item-selected-bg': '#f5f7ff', // color-background-item-selected
  'status-info-bg': '#f5f7ff', // color-background-status-info
  'status-success-bg': '#effff1', // color-background-status-success
  'status-warning-bg': '#fffde5', // color-background-status-warning
  'status-error-bg': '#fff5f5', // color-background-status-error
  'top-nav': '#f9f9f9', // the console's top bar is light now
  'on-top-nav': '#161512',
  focus: '#295eff', // color-border-item-focused
  'badge-grey': '#6f6b63',
  'button-normal-bg': '#f9f9f9', // color-background-button-normal-default
  'button-normal-text': '#3e3b35', // color-text-button-normal-default
  'button-primary': '#262420', // color-background-button-primary-default
  'button-primary-hover': '#3e3b35', // color-background-button-primary-hover
  'on-button-primary': '#f9f9f9', // color-text-button-primary-default
  'toggle-open': '#5c7fff', // color-background-layout-toggle-selected-default
  'on-toggle-open': '#ffffff', // color-text-layout-toggle-selected
  'column-header': '#4c4942', // color-text-column-header
  'segment-active': '#f5f7ff', // color-background-segment-active
  'on-segment-active': '#1b1a17', // color-text-segment-active
  field: '#ffffff', // color-background-input-default
}

const dark = {
  background: '#100f0d',
  'on-background': '#bab7b0',
  surface: '#161512',
  'on-surface': '#bab7b0',
  'surface-bright': '#1b1a17',
  'surface-light': '#1b1a17',
  'surface-variant': '#bab7b0',
  'on-surface-variant': '#161512',
  primary: '#7598ff',
  'on-primary': '#161512',
  secondary: '#aca9a2',
  'on-secondary': '#161512',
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
  field: '#100f0d',
}

export const awsThemes = {
  light: { dark: false, colors: light },
  dark: { dark: true, colors: dark },
}
