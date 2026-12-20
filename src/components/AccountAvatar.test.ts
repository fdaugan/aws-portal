import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { useServiceIconsStore } from '../stores/service-icons.ts'
import { ICON_SVG } from '../test-utils/icons.ts'
import { mount, settle } from '../test-utils/mount.ts'
import AccountAvatar from './AccountAvatar.vue'

const S3 = 'Arch_Amazon-Simple-Storage-Service_16.svg'

/** A Pinia whose icons are loaded, or none. */
function withIcons(icons: Record<string, string>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (Object.keys(icons).length) useServiceIconsStore().replace({ source: 'p', icons })
  return pinia
}

describe('AccountAvatar', () => {
  afterEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('fills the avatar with the AWS icon chosen for the account', async () => {
    const { el, unmount } = mount(AccountAvatar, { prefs: { icon: `aws:${S3}`, color: 'green' }, name: 'shop-prod' }, withIcons({ [S3]: ICON_SVG }))
    await settle()
    const img = el.querySelector('img')
    expect(img?.getAttribute('src')).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICON_SVG)}`)
    expect(img?.getAttribute('alt')).toBe('')
    expect(el.textContent).not.toContain('SP')
    unmount()
  })

  it("shows the initials when that AWS icon isn't in this browser", async () => {
    const { el, unmount } = mount(AccountAvatar, { prefs: { icon: `aws:${S3}`, color: 'green' }, name: 'shop-prod' }, withIcons({}))
    await settle()
    expect(el.querySelector('img')).toBeNull()
    expect(el.textContent).toContain('SP')
    unmount()
  })

  it('still shows a Material icon', async () => {
    const { el, unmount } = mount(AccountAvatar, { prefs: { icon: 'mdi-cart' }, name: 'shop-prod' }, withIcons({}))
    await settle()
    expect(el.querySelector('.mdi-cart')).not.toBeNull()
    unmount()
  })
})
