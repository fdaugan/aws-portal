import { describe, expect, it } from 'vitest'
import { extractIconNames } from './icons.ts'

describe('extractIconNames', () => {
  it('lists unique icon names from the Material Design Icons stylesheet', () => {
    const css = '.mdi-account::before{content:"\\F0004"}.mdi-account-box::before{}.mdi-account::before{}.mdi-set,.mdi:before{}'
    expect(extractIconNames(css)).toEqual(['account', 'account-box'])
  })
})
