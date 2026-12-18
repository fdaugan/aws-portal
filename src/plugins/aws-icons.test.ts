import { describe, expect, it } from 'vitest'
import { ICON_NAMES } from './aws-icon-names.ts'
import { AWS_ICON_SVGS } from './aws-icons.generated.ts'
import { CONTROL_SVGS, awsAliases, resolveIcon } from './aws-icons.ts'

describe('resolveIcon', () => {
  it('draws a Cloudscape icon from its artwork', () => {
    const r = resolveIcon('star')
    expect(r.kind).toBe('svg')
    expect(r.kind === 'svg' && r.svg).toContain('viewBox="0 0 16 16"')
  })
  it('leaves Material Design Icons names to the mdi set, so account icons keep working', () => {
    expect(resolveIcon('mdi-account')).toEqual({ kind: 'mdi', name: 'mdi-account' })
  })
  it('draws the checkbox and radio controls', () => {
    expect(resolveIcon('aws-checkbox-on').kind).toBe('svg')
    expect(resolveIcon('aws-radio-off').kind).toBe('svg')
  })
  it('reports an unknown name as missing', () => {
    expect(resolveIcon('nope')).toEqual({ kind: 'missing' })
  })
})

describe('awsAliases', () => {
  it('maps Vuetify aliases to Cloudscape icons', () => {
    expect(awsAliases.expand).toBe('angle-down')
    expect(awsAliases.close).toBe('close')
    expect(awsAliases.dropdown).toBe('caret-down-filled')
    expect(awsAliases.checkboxOn).toBe('aws-checkbox-on')
    expect(awsAliases.radioOn).toBe('aws-radio-on')
  })
  it('resolves every alias to something drawable', () => {
    for (const [alias, value] of Object.entries(awsAliases)) {
      expect(typeof value === 'string' && resolveIcon(value).kind, alias).not.toBe('missing')
    }
  })
})

describe('vendored artwork', () => {
  it('holds every icon the app names', () => {
    for (const name of ICON_NAMES) expect(AWS_ICON_SVGS[name], name).toBeDefined()
  })
  it('contains drawing only, nothing that runs', () => {
    for (const svg of [...Object.values(AWS_ICON_SVGS), ...Object.values(CONTROL_SVGS)]) {
      expect(svg).not.toMatch(/<script|\son[a-z]+=|javascript:/i)
    }
  })
})
