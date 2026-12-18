import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAwsStore } from '../stores/aws.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { useSettingsStore } from '../stores/settings.ts'
import SessionPicker from './SessionPicker.vue'

describe('SessionPicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('says "Copied" below the top bar when the sign-in command is copied', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    const { el, unmount } = mount(SessionPicker)
    useAwsStore().sessions = [
      {
        id: 'https://acme.example/start',
        name: 'acme',
        startUrl: 'https://acme.example/start',
        ssoRegion: 'eu-west-1',
        token: { status: 'expired' },
        canSignIn: false,
        loginCommand: 'aws sso login --sso-session acme',
      },
    ]
    await settle()
    el.querySelector<HTMLButtonElement>('.aws-copy button')!.click()
    await settle()
    expect(el.querySelector('.aws-copy__popover--bottom')?.textContent).toContain('Copied')
    unmount()
  })

  it('explains the session status in a tooltip', async () => {
    vi.stubGlobal('visualViewport', {
      width: 1440, height: 900, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
      addEventListener() {}, removeEventListener() {},
    })
    const { el, unmount } = mount(SessionPicker)
    useAwsStore().sessions = [
      {
        id: 'https://legacy.example/start',
        name: 'legacy',
        startUrl: 'https://legacy.example/start',
        ssoRegion: 'eu-west-3',
        token: { status: 'valid', expiresAt: new Date(Date.now() + 22 * 60_000).toISOString(), renewable: true },
        canSignIn: true,
        loginCommand: 'aws sso login --sso-session legacy',
      },
    ]
    await settle()
    const status = el.querySelector<HTMLElement>('.aws-top-nav__status')!
    expect(status.getAttribute('tabindex')).toBe('0')
    status.dispatchEvent(new Event('mouseenter'))
    status.focus()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    expect(document.querySelector('.v-tooltip')?.textContent).toContain('renewed automatically')
    unmount()
  })

  it('shows the user of the current session, once known', async () => {
    const id = 'https://acme.example/start'
    const { el, unmount } = mount(SessionPicker)
    useAwsStore().sessions = [
      { id, name: 'acme', startUrl: id, ssoRegion: 'eu-west-1', token: { status: 'valid' }, canSignIn: true, loginCommand: '' },
    ]
    useSettingsStore().settings.selectedSessionId = id
    await settle()
    expect(el.querySelector('.aws-top-nav__user')).toBeNull()
    useSettingsStore().setUserName(id, 'alice@example.com')
    await settle()
    const user = el.querySelector('.aws-top-nav__user')!
    expect(user.textContent?.trim()).toBe('alice@example.com')
    expect(user.getAttribute('title')).toBe('Signed in to acme as alice@example.com')
    unmount()
  })
})
