import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAccountViews } from '../domain/listing.ts'
import { useViewStore } from '../stores/view.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { ACME_ACCOUNTS, ACME_ID, twoSessions } from '../test-utils/sessions.ts'
import AccountEditDialog from './AccountEditDialog.vue'
import AccountList from './AccountList.vue'
import OuTree from './OuTree.vue'
import PageHeader from './PageHeader.vue'

describe('tags', () => {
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

  it('are typed in Edit account, then saved cleaned', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { tags: ['billing'] })
    const [view] = buildAccountViews(ACME_ACCOUNTS, settings.session(ACME_ID), { id: ACME_ID, name: 'acme' })
    const dialog = mount(AccountEditDialog, { target: { sessionId: ACME_ID, view } }, pinia)
    await settle()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Tags"]')!
    expect(input).not.toBeNull()
    input.focus()
    input.value = ' prod '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    ;[...document.querySelectorAll<HTMLButtonElement>('.aws-modal__footer button')].find((b) => b.textContent?.trim() === 'Save')!.click()
    await settle()
    expect(settings.accountPrefs(ACME_ID, '111111111111').tags).toEqual(['billing', 'prod'])
    dialog.unmount()
  })

  it('show on the account row', async () => {
    const { el, unmount } = mount(AccountList)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { tags: ['prod', 'billing'] })
    await settle()
    const row = el.querySelector('.account-row')!
    expect([...row.querySelectorAll('.account-row__tag')].map((t) => t.textContent?.trim())).toEqual(['prod', 'billing'])
    unmount()
  })

  it('are listed in the side panel with their counts; a click filters on one, a second click ends it', async () => {
    const { el, unmount } = mount(OuTree)
    const { settings } = twoSessions()
    settings.updateAccount(ACME_ID, '111111111111', { tags: ['prod'] })
    settings.updateAccount(ACME_ID, '222222222222', { tags: ['Prod', 'web'] })
    await settle()
    const tags = [...el.querySelectorAll<HTMLButtonElement>('.aws-side-nav__tag')]
    expect(tags.map((t) => [...t.querySelectorAll('span')].map((s) => s.textContent))).toEqual([
      ['prod', '2'],
      ['web', '1'],
    ])
    tags[0]!.click()
    await settle()
    expect(useViewStore().tag).toBe('prod')
    expect(tags[0]!.getAttribute('aria-pressed')).toBe('true')
    tags[0]!.click()
    await settle()
    expect(useViewStore().tag).toBeUndefined()
    unmount()
  })

  it('show the tag filtered on next to the filter, with a button to remove it', async () => {
    const { el, unmount } = mount(PageHeader)
    twoSessions()
    useViewStore().tag = 'prod'
    await settle()
    expect(el.textContent).toContain('Tag: prod')
    el.querySelector<HTMLButtonElement>('[aria-label="Remove the tag filter"]')!.click()
    await settle()
    expect(useViewStore().tag).toBeUndefined()
    unmount()
  })
})
