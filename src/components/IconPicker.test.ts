import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useServiceIconsStore } from '../stores/service-icons.ts'
import { ICON_SVG } from '../test-utils/icons.ts'
import { mount, settle } from '../test-utils/mount.ts'

vi.mock('../domain/icons.ts', () => ({ loadIconNames: async () => ['cart', 'database'] }))
const { default: IconPicker } = await import('./IconPicker.vue')

const S3 = 'Arch_Amazon-Simple-Storage-Service_16.svg'
const STORAGE = 'Arch-Category_Storage_16.svg'

function withIcons(icons: Record<string, string>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (Object.keys(icons).length) useServiceIconsStore().replace({ source: 'p', icons })
  return pinia
}
const wait = async () => {
  await new Promise((r) => setTimeout(r, 30))
  await settle()
}
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')]
const byText = (text: string) => buttons().find((b) => b.textContent?.trim() === text)!
const byLabel = (label: string) => buttons().find((b) => b.getAttribute('aria-label') === label)
async function hover(el: HTMLElement) {
  el.dispatchEvent(new Event('mouseenter'))
  await new Promise((r) => setTimeout(r, 50))
  await settle()
  return [...document.querySelectorAll('.v-tooltip.v-overlay--active')].map((t) => t.textContent).join(' ')
}
const dialogText = () => document.querySelector('.aws-modal')?.textContent ?? ''

describe('IconPicker', () => {
  // happy-dom has no visualViewport, which Vuetify's overlays read to position themselves.
  beforeEach(() => {
    vi.stubGlobal('visualViewport', {
      width: 1440, height: 900, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
      addEventListener() {}, removeEventListener() {},
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('offers the loaded AWS icons first, searchable by name, and picks one', async () => {
    const picked = vi.fn()
    const { unmount } = mount(IconPicker, { 'onUpdate:modelValue': picked }, withIcons({ [S3]: ICON_SVG, [STORAGE]: ICON_SVG }))
    await settle()
    byText('Choose icon').click()
    await wait()
    expect(byText('AWS').getAttribute('aria-pressed')).toBe('true')
    expect(byLabel('Amazon Simple Storage Service')).toBeDefined()
    expect(byLabel('Storage (category)')).toBeDefined()
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Search icons"]')!
    search.value = 'simple'
    search.dispatchEvent(new Event('input'))
    await wait()
    expect(byLabel('Storage (category)')).toBeUndefined()
    byLabel('Amazon Simple Storage Service')!.click()
    await settle()
    expect(picked).toHaveBeenCalledWith(`aws:${S3}`)
    unmount()
  })

  it('opens on the Material icons when no AWS icon is loaded, and says where to get them', async () => {
    const picked = vi.fn()
    const { unmount } = mount(IconPicker, { 'onUpdate:modelValue': picked }, withIcons({}))
    await settle()
    byText('Choose icon').click()
    await wait()
    expect(byText('Material').getAttribute('aria-pressed')).toBe('true')
    byLabel('cart')!.click()
    await settle()
    expect(picked).toHaveBeenCalledWith('mdi-cart')
    byText('Choose icon').click()
    await wait()
    byText('AWS').click()
    await wait()
    expect(dialogText()).toContain('Settings → Service icons')
    unmount()
  })

  it('names each icon in a tooltip', async () => {
    const { unmount } = mount(IconPicker, {}, withIcons({ [S3]: ICON_SVG }))
    await settle()
    byText('Choose icon').click()
    await wait()
    expect(await hover(byLabel('Amazon Simple Storage Service')!)).toContain('Amazon Simple Storage Service')
    byText('Material').click()
    await wait()
    expect(await hover(byLabel('cart')!)).toContain('cart')
    expect(byLabel('cart')!.querySelector('.v-icon')?.className).toContain('mdi-cart')
    unmount()
  })

  it('explains each icon set in a tooltip', async () => {
    const { unmount } = mount(IconPicker, {}, withIcons({ [S3]: ICON_SVG }))
    await settle()
    byText('Choose icon').click()
    await wait()
    expect(await hover(byText('AWS'))).toContain("AWS's Architecture Icons, from Settings → Service icons")
    unmount()
    document.body.innerHTML = ''
    const again = mount(IconPicker, {}, withIcons({ [S3]: ICON_SVG }))
    await settle()
    byText('Choose icon').click()
    await wait()
    expect(await hover(byText('Material'))).toContain('Material Design Icons')
    again.unmount()
  })

  it('shows the chosen AWS icon in its preview', async () => {
    const { el, unmount } = mount(IconPicker, { modelValue: `aws:${S3}` }, withIcons({ [S3]: ICON_SVG }))
    await settle()
    expect(el.querySelector('.v-avatar img')?.getAttribute('src')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
    unmount()
  })
})
