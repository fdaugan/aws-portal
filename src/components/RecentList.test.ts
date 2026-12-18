import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptySession } from '../domain/settings-schema.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { mount, settle } from '../test-utils/mount.ts'
import RecentList from './RecentList.vue'

const id = 'https://acme.example/start'

async function setup(onEdit = vi.fn()) {
  const page = mount(RecentList, { onEdit })
  const settings = useSettingsStore()
  settings.settings.selectedSessionId = id
  const session = emptySession()
  session.recents = [{ accountId: '111111111111', roleName: 'Admin', at: new Date().toISOString() }]
  settings.settings.sessions[id] = session
  useAwsStore().sessions = [
    { id, name: 'acme', startUrl: id, ssoRegion: 'eu-west-1', token: { status: 'valid' }, canSignIn: true, loginCommand: '' },
  ]
  useAwsStore().accounts = [{ accountId: '111111111111', accountName: 'alpha', roles: ['Admin'] }]
  await settle()
  return { ...page, settings }
}

describe('RecentList', () => {
  afterEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('adds and removes a recently opened account from the favorites', async () => {
    const { el, settings, unmount } = await setup()
    expect(el.querySelector('.recent-row .aws-link--account')?.textContent?.trim()).toBe('alpha')
    const star = () => el.querySelector<HTMLButtonElement>('.recent-row [aria-label$="favorites"]')!
    expect([star().getAttribute('aria-label'), star().getAttribute('aria-pressed')]).toEqual(['Add alpha to favorites', 'false'])
    star().click()
    await settle()
    expect(settings.settings.sessions[id]!.accounts['111111111111']?.favorite).toBe(true)
    expect([star().getAttribute('aria-label'), star().getAttribute('aria-pressed')]).toEqual(['Remove alpha from favorites', 'true'])
    unmount()
  })

  it('asks to edit the account of a row', async () => {
    const onEdit = vi.fn()
    const { el, unmount } = await setup(onEdit)
    el.querySelector<HTMLButtonElement>('.recent-row [aria-label="Edit alpha"]')!.click()
    await settle()
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'alpha' }))
    expect(el.querySelector('thead')?.textContent).toContain('Actions')
    unmount()
  })
})
