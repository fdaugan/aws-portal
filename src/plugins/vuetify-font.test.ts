import { describe, expect, it } from 'vitest'
import source from './vuetify.ts?raw'

describe('bundled font', () => {
  it('bundles Inter, the open stand-in for the console font, instead of Open Sans', () => {
    expect(source).toContain(`'@fontsource-variable/inter'`)
    expect(source).not.toContain('open-sans')
  })
})
