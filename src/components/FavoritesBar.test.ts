import { afterEach, describe, expect, it } from 'vitest'
import { emptySession } from '../domain/settings-schema.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { mount, settle } from '../test-utils/mount.ts'
import FavoritesBar from './FavoritesBar.vue'

describe('FavoritesBar', () => {
  afterEach(() => localStorage.clear())

  it('gives a cut role name its full text as a title', async () => {
    const id = 'https://acme.example/start'
    const role = 'AWSReservedSSO_DataPlatformEngineeringReadOnlyAccess'
    const { el, unmount } = mount(FavoritesBar)
    const settings = useSettingsStore()
    settings.settings.selectedSessionId = id
    const session = emptySession()
    session.accounts['111111111111'] = { favorite: true, lastRole: role }
    settings.settings.sessions[id] = session
    const aws = useAwsStore()
    aws.sessions = [
      { id, name: 'acme', startUrl: id, ssoRegion: 'eu-west-1', token: { status: 'valid' }, canSignIn: true, loginCommand: '' },
    ]
    aws.accounts = [{ accountId: '111111111111', accountName: 'data', roles: [role] }]
    await settle()
    const roleValue = [...el.querySelectorAll('.aws-kv dd')].find((dd) => dd.textContent?.includes(role))
    expect(roleValue?.getAttribute('title')).toBe(role)
    unmount()
  })

  it('removes a favorite from its card and moves the focus to the next card', async () => {
    const id = 'https://acme.example/start'
    const { el, unmount } = mount(FavoritesBar)
    const settings = useSettingsStore()
    settings.settings.selectedSessionId = id
    const session = emptySession()
    session.accounts['111111111111'] = { favorite: true }
    session.accounts['222222222222'] = { favorite: true }
    settings.settings.sessions[id] = session
    useAwsStore().sessions = [
      { id, name: 'acme', startUrl: id, ssoRegion: 'eu-west-1', token: { status: 'valid' }, canSignIn: true, loginCommand: '' },
    ]
    useAwsStore().accounts = [
      { accountId: '111111111111', accountName: 'alpha', roles: [] },
      { accountId: '222222222222', accountName: 'beta', roles: [] },
    ]
    await settle()
    expect([...el.querySelectorAll('.favorite .aws-link--account')].map((a) => a.textContent?.trim())).toEqual(['alpha', 'beta'])
    const remove = el.querySelector<HTMLButtonElement>('[aria-label="Remove alpha from favorites"]')
    expect(remove?.getAttribute('aria-pressed')).toBe('true')
    remove!.click()
    await settle()
    expect(settings.settings.sessions[id]!.accounts['111111111111']?.favorite).toBeUndefined()
    expect([...el.querySelectorAll('.favorite')].map((c) => c.textContent)).toEqual([expect.stringContaining('beta')])
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove beta from favorites')
    unmount()
  })
})
