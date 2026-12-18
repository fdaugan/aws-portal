import { h } from 'vue'
import type { IconAliases, IconProps, IconSet } from 'vuetify'
import { aliases as mdiAliases, mdi } from 'vuetify/iconsets/mdi'
import { AWS_ICON_SVGS } from './aws-icons.generated.ts'

/**
 * Cloudscape's checkbox and radio drawings (visual refresh geometry). The box or ring takes the accent from
 * currentColor when on; the classes give the border and the mark their theme colors (src/styles/cloudscape.css).
 */
export const CONTROL_SVGS = {
  'aws-checkbox-off':
    '<svg viewBox="0 0 16 16"><rect class="aws-control-off" x="0.5" y="0.5" rx="3" ry="3" width="15" height="15"></rect></svg>',
  'aws-checkbox-on':
    '<svg viewBox="0 0 16 16"><rect class="aws-control-on" x="0.5" y="0.5" rx="3" ry="3" width="15" height="15"></rect><polyline class="aws-control-mark" points="3.5,8 7,11 12,4"></polyline></svg>',
  'aws-checkbox-indeterminate':
    '<svg viewBox="0 0 16 16"><rect class="aws-control-on" x="0.5" y="0.5" rx="3" ry="3" width="15" height="15"></rect><polyline class="aws-control-mark" points="3.5,8 12.5,8"></polyline></svg>',
  'aws-radio-off': '<svg viewBox="0 0 16 16"><circle class="aws-control-off" cx="8" cy="8" r="7.5"></circle></svg>',
  'aws-radio-on':
    '<svg viewBox="0 0 16 16"><circle class="aws-control-on" cx="8" cy="8" r="7.5"></circle><circle class="aws-control-dot" cx="8" cy="8" r="3.2"></circle></svg>',
} as const satisfies Record<string, string>

export type IconResolution = { kind: 'svg'; svg: string } | { kind: 'mdi'; name: string } | { kind: 'missing' }

const ARTWORK: Record<string, string> = { ...AWS_ICON_SVGS, ...CONTROL_SVGS }

/** Only names from the vendored artwork draw markup; anything else is never turned into HTML. */
export function resolveIcon(name: string): IconResolution {
  if (name.startsWith('mdi-')) return { kind: 'mdi', name }
  const svg = Object.hasOwn(ARTWORK, name) ? ARTWORK[name] : undefined
  return svg ? { kind: 'svg', svg } : { kind: 'missing' }
}

/** Vuetify's built-in icon names, drawn with Cloudscape icons; the few without one keep their Material icon. */
export const awsAliases: IconAliases = {
  ...mdiAliases,
  collapse: 'angle-up',
  expand: 'angle-down',
  close: 'close',
  clear: 'close',
  cancel: 'close',
  delete: 'close',
  complete: 'check',
  success: 'status-positive',
  info: 'status-info',
  warning: 'status-warning',
  error: 'status-negative',
  prev: 'angle-left',
  next: 'angle-right',
  first: 'angle-left-double',
  last: 'angle-right-double',
  sortAsc: 'caret-up-filled',
  sortDesc: 'caret-down-filled',
  menu: 'menu',
  subgroup: 'caret-down-filled',
  dropdown: 'caret-down-filled',
  treeviewCollapse: 'caret-down-filled',
  treeviewExpand: 'caret-right-filled',
  edit: 'edit',
  ratingEmpty: 'star',
  ratingFull: 'star-filled',
  ratingHalf: 'star-half',
  file: 'file',
  plus: 'add-plus',
  minus: 'subtract-minus',
  calendar: 'calendar',
  upload: 'upload',
  checkboxOn: 'aws-checkbox-on',
  checkboxOff: 'aws-checkbox-off',
  checkboxIndeterminate: 'aws-checkbox-indeterminate',
  radioOn: 'aws-radio-on',
  radioOff: 'aws-radio-off',
}

/** Vuetify's default icon set: Cloudscape artwork inline, `mdi-…` names through the Material Design Icons font. */
export const awsIconSet: IconSet = {
  component: (props: IconProps) => {
    const r = resolveIcon(typeof props.icon === 'string' ? props.icon : '')
    if (r.kind === 'mdi') return h(mdi.component, { ...props, icon: r.name })
    return h(props.tag, { class: 'aws-icon', innerHTML: r.kind === 'svg' ? r.svg : '' })
  },
}
