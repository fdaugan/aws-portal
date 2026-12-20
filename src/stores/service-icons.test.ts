import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SERVICES } from '../../shared/services.ts'
import { ICON_SVG } from '../test-utils/icons.ts'
import { SERVICE_ICONS_KEY, useServiceIconsStore } from './service-icons.ts'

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
    useServiceIconsStore().replace({ source: 'Icon-package_test', icons: { s3: ICON_SVG } })
    expect(JSON.parse(localStorage.getItem(SERVICE_ICONS_KEY)!)).toEqual({ source: 'Icon-package_test', icons: { s3: ICON_SVG } })
    setActivePinia(createPinia())
    const again = useServiceIconsStore()
    expect([again.count, again.total, again.source]).toEqual([1, SERVICES.length, 'Icon-package_test'])
  })

  it('gives a link the icon of its service as an image URL', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'p', icons: { dynamodb: ICON_SVG } })
    expect(store.urlFor('dynamodbv2/home#tables')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
    expect(store.urlFor('s3')).toBeUndefined()
    expect(store.urlFor('sagemaker/home')).toBeUndefined()
  })

  it('removes the icons from the page and the browser', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'p', icons: { s3: ICON_SVG } })
    store.remove()
    expect([store.count, store.source]).toEqual([0, undefined])
    expect(localStorage.getItem(SERVICE_ICONS_KEY)).toBeNull()
  })

  it('uses only the valid icons of a stored value', () => {
    const cases: [string, number][] = [
      ['not json', 0],
      ['[]', 0],
      [JSON.stringify({ source: 'p', icons: { s3: 42, ec2: ICON_SVG, unknown: ICON_SVG, lambda: '<html></html>' } }), 1],
    ]
    for (const [stored, count] of cases) {
      localStorage.setItem(SERVICE_ICONS_KEY, stored)
      setActivePinia(createPinia())
      expect(useServiceIconsStore().count).toBe(count)
    }
  })

  it('says so, and keeps the icons it had, when the browser cannot store them', () => {
    const store = useServiceIconsStore()
    store.replace({ source: 'a', icons: { s3: ICON_SVG } })
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(() => store.replace({ source: 'b', icons: { ec2: ICON_SVG } })).toThrow(
      'The service icons could not be kept: the browser storage is full or unavailable.',
    )
    expect([store.source, store.count, store.urlFor('s3') !== undefined]).toEqual(['a', 1, true])
  })
})
