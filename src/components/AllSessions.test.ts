import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useViewStore } from '../stores/view.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { ACME_ID, LEGACY_ID, twoSessions } from '../test-utils/sessions.ts'
import AccountList from './AccountList.vue'
import OuTree from './OuTree.vue'
import SessionNotices from './SessionNotices.vue'
import SessionPicker from './SessionPicker.vue'

describe('the all-sessions list', () => {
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

  it('is offered in the session menu, and then named in the top bar instead of a session status', async () => {
    const { el, unmount } = mount(SessionPicker)
    const { aws, settings } = twoSessions()
    await settle()
    el.querySelector<HTMLButtonElement>('.aws-top-nav__utility')!.click()
    await new Promise((r) => setTimeout(r, 50))
    await settle()
    const item = [...document.querySelectorAll<HTMLElement>('.aws-session-menu .v-list-item')].find((i) =>
      i.textContent?.includes('All sessions'),
    )
    expect(item).toBeDefined()
    item!.click()
    await settle()
    expect(settings.settings.global.allSessions).toBe(true)
    expect(aws.allSessions).toBe(true)
    expect(el.querySelector('.aws-top-nav__utility')?.textContent).toContain('Session: All sessions')
    expect(el.querySelector('.aws-top-nav__status')).toBeNull()
    unmount()
  })

  it('lists the accounts of every session, each with its session', async () => {
    const { el, unmount } = mount(AccountList)
    twoSessions({ all: true })
    await settle()
    const rows = [...el.querySelectorAll('.account-row')].map((r) => [
      r.querySelector('.aws-link--account')?.textContent?.trim(),
      r.querySelector('.account-row__session')?.textContent?.trim(),
    ])
    expect(rows).toEqual([
      ['acme-billing', 'acme'],
      ['acme-web', 'acme'],
      ['legacy-main', 'legacy-corp'],
    ])
    unmount()
  })

  it('does not name the session when the list covers one', async () => {
    const { el, unmount } = mount(AccountList)
    twoSessions()
    await settle()
    expect(el.querySelectorAll('.account-row')).toHaveLength(2)
    expect(el.querySelector('.account-row__session')).toBeNull()
    unmount()
  })

  it('starts the side panel tree with the sessions, and filters on the one picked', async () => {
    const { el, unmount } = mount(OuTree)
    twoSessions({ all: true })
    await settle()
    expect(el.querySelector('.aws-side-nav__context')?.textContent).toBe('All sessions')
    const names = [...el.querySelectorAll('.aws-side-nav__name')].map((n) => n.textContent)
    expect(names.slice(0, 1)).toEqual(['acme'])
    expect(names).toContain('legacy-corp')
    const legacy = [...el.querySelectorAll<HTMLElement>('.v-treeview-item')].find((i) => i.textContent?.includes('legacy-corp'))!
    legacy.click()
    await settle()
    expect(useViewStore().ouSession).toBe(LEGACY_ID)
    expect(useViewStore().ouNode).toBeUndefined()
    unmount()
  })

  it('asks for a sign-in to each session that needs one, with its own button', async () => {
    const { el, unmount } = mount(SessionNotices)
    const { aws } = twoSessions({ all: true, legacy: 'expired' })
    const signIn = vi.spyOn(aws, 'signIn').mockResolvedValue()
    await settle()
    expect(el.textContent).toContain('legacy-corp')
    expect(el.textContent).not.toContain('acme')
    ;[...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Sign in'))!.click()
    expect(signIn).toHaveBeenCalledWith(LEGACY_ID)
    expect(el.textContent).toContain('from the last list read')
    unmount()
  })

  it('asks for a sign-in to list the accounts of a session never read', async () => {
    const { el, unmount } = mount(SessionNotices)
    const { settings } = twoSessions({ all: true, legacy: 'expired' })
    delete settings.session(LEGACY_ID).accountsCache
    await settle()
    expect(el.textContent).toContain('Sign in to legacy-corp to list its accounts.')
    expect(el.textContent).not.toContain('last list read')
    expect(ACME_ID).not.toBe(LEGACY_ID)
    unmount()
  })
})
