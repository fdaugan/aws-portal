import { describe, expect, it } from 'vitest'
import { REGIONS, regionFlag, regionTitle } from '../../shared/regions.ts'

describe('regions', () => {
  it("names each region's country with its flag emoji", () => {
    expect(regionFlag('eu-west-3')).toBe('🇫🇷')
    expect(regionFlag('us-east-1')).toBe('🇺🇸')
    expect(regionFlag('ap-east-1')).toBe('🇭🇰')
    expect(regionFlag('me-central-1')).toBe('🇦🇪')
    expect(regionFlag('xx-nowhere-1')).toBeUndefined()
    for (const r of REGIONS) expect(regionFlag(r.id), r.id).toMatch(/^[\u{1F1E6}-\u{1F1FF}]{2}$/u)
  })

  it('titles a region with its flag, id and name', () => {
    expect(regionTitle(REGIONS.find((r) => r.id === 'eu-west-3')!)).toBe('🇫🇷 eu-west-3 — Europe (Paris)')
  })
})
