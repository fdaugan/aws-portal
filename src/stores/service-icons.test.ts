import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SERVICES } from '../../shared/services.ts'
import { ICON_SVG } from '../test-utils/icons.ts'
import { SERVICE_ICONS_KEY, useServiceIconsStore } from './service-icons.ts'

const S3 = 'Arch_Amazon-Simple-Storage-Service_16.svg'
const EC2 = 'Arch_Amazon-EC2_16.svg'
const STORAGE = 'Arch-Category_Storage_16.svg'
const url = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

describe('service icons store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('keeps the loaded icons across page loads', () => {
    useServiceIconsStore().replace({ source: 'Icon-package_test', icons: { [S3]: ICON_SVG, 'Arch_Amazon-FSx_16.svg': ICON_SVG } })
    expect(JSON.parse(localStorage.getItem(SERVICE_ICONS_KEY)!)).toEqual({
      version: 2,
      source: 'Icon-package_test',
      icons: { [S3]: ICON_SVG, 'Arch_Amazon-FSx_16.svg': ICON_SVG },
    })
    setActivePinia(createPinia())
    const again = useServiceIconsStore()
    expect([again.count, again.serviceCount, again.serviceTotal, again.source]).toEqual([2, 1, SERVICES.length, 'Icon-package_test'])
  })

  it('still shows icons stored by the previous version', () => {
    localStorage.setItem(SERVICE_ICONS_KEY, JSON.stringify({ source: 'p', icons: { s3: ICON_SVG } }))
    const store = useServiceIconsStore()
    expect(store.icons).toEqual({ [S3]: ICON_SVG })
    expect(store.serviceCount).toBe(1)
    expect(store.urlFor('s3')).toBe(url(ICON_SVG))
  })

  it('gives a link the icon of its service as an image URL', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'p', icons: { 'Arch_Amazon-DynamoDB_16.svg': ICON_SVG } })
    expect(store.urlFor('dynamodbv2/home#tables')).toBe(url(ICON_SVG))
    expect(store.urlFor('s3')).toBeUndefined()
    expect(store.urlFor('sagemaker/home')).toBeUndefined()
  })

  it('lists the icons by name for the picker', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'p', icons: { [STORAGE]: ICON_SVG, [S3]: ICON_SVG } })
    expect(store.names).toEqual([S3, STORAGE])
    expect(store.urlOf(S3)).toBe(url(ICON_SVG))
    expect(store.urlOf('Arch_AWS-Lambda_16.svg')).toBeUndefined()
  })

  it('removes the icons from the page and the browser', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'p', icons: { [S3]: ICON_SVG } })
    store.remove()
    expect([store.count, store.source]).toEqual([0, undefined])
    expect(localStorage.getItem(SERVICE_ICONS_KEY)).toBeNull()
  })

  it('uses only the valid icons of a stored value', () => {
    const cases: [string, number][] = [
      ['not json', 0],
      ['[]', 0],
      [JSON.stringify({ source: 'p', icons: { s3: 42, ec2: ICON_SVG, unknown: ICON_SVG, lambda: '<html></html>' } }), 1],
      [
        JSON.stringify({
          version: 2,
          source: 'p',
          icons: { [S3]: 42, [EC2]: ICON_SVG, 'readme.txt': ICON_SVG, 'Arch_AWS-Lambda_16.svg': '<html></html>', toString: ICON_SVG },
        }),
        1,
      ],
    ]
    for (const [stored, count] of cases) {
      localStorage.setItem(SERVICE_ICONS_KEY, stored)
      setActivePinia(createPinia())
      expect(useServiceIconsStore().count).toBe(count)
    }
  })

  it('says so, and keeps the icons it had, when the browser cannot store them', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'a', icons: { [S3]: ICON_SVG } })
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(() => store.replace({ source: 'b', icons: { [EC2]: ICON_SVG } })).toThrow(
      'The service icons could not be kept: the browser storage is full or unavailable.',
    )
    expect([store.source, store.count, store.urlFor('s3') !== undefined]).toEqual(['a', 1, true])
  })
})
