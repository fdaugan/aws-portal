import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useServiceIconsStore } from '../stores/service-icons.ts'
import { ICON_SVG } from '../test-utils/icons.ts'
import { mount, settle } from '../test-utils/mount.ts'
import ServiceSelect from './ServiceSelect.vue'

const S3 = 'Arch_Amazon-Simple-Storage-Service_16.svg'
const DYNAMODB = 'Arch_Amazon-DynamoDB_16.svg'
const url = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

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
async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('.v-combobox input')!
  input.focus()
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await wait()
}
const option = (text: string) => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim() === text)

describe('ServiceSelect', () => {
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

  it("shows the chosen service's AWS icon in the field once the icons are loaded", async () => {
    const { el, unmount } = mount(ServiceSelect, { label: 'Default service', modelValue: 's3' }, withIcons({ [S3]: ICON_SVG }))
    await settle()
    expect(el.querySelector('.v-field img')?.getAttribute('src')).toBe(url(ICON_SVG))
    unmount()
  })

  it('shows no icon without them, or for a console path', async () => {
    const first = mount(ServiceSelect, { label: 'Default service', modelValue: 's3' }, withIcons({}))
    await settle()
    expect(first.el.querySelector('img')).toBeNull()
    first.unmount()
    const second = mount(ServiceSelect, { label: 'Default service', modelValue: 'sagemaker/home' }, withIcons({ [S3]: ICON_SVG }))
    await settle()
    expect(second.el.querySelector('img')).toBeNull()
    second.unmount()
  })

  it('lists the services with their icons, and stores the id of the one picked', async () => {
    const picked = vi.fn()
    const { unmount } = mount(ServiceSelect, { label: 'Default service', 'onUpdate:modelValue': picked }, withIcons({ [DYNAMODB]: ICON_SVG }))
    await settle()
    await type('dyn')
    const dynamo = option('DynamoDB')
    expect(dynamo?.querySelector('img')?.getAttribute('src')).toBe(url(ICON_SVG))
    dynamo!.click()
    await settle()
    expect(picked).toHaveBeenLastCalledWith('dynamodb')
    unmount()
  })

  it('keeps the list aligned: a service without its icon gets an empty space in its place', async () => {
    const { unmount } = mount(ServiceSelect, { label: 'Default service' }, withIcons({ [DYNAMODB]: ICON_SVG }))
    await settle()
    await type('athena')
    expect(option('Athena')?.querySelector('.service-icon--empty')).not.toBeNull()
    unmount()
  })

  it('keeps a typed console path as typed', async () => {
    const picked = vi.fn()
    const { unmount } = mount(ServiceSelect, { label: 'Default service', 'onUpdate:modelValue': picked }, withIcons({}))
    await settle()
    await type('cloudwatch/home#dashboards')
    expect(picked).toHaveBeenLastCalledWith('cloudwatch/home#dashboards')
    unmount()
  })
})
