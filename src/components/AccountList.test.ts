import { afterEach, describe, expect, it } from 'vitest'
import type { SessionInfo } from '../../shared/api-types.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'
import { mount, settle } from '../test-utils/mount.ts'
import AccountList from './AccountList.vue'

describe('AccountList', () => {
  afterEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('offers sorting by name, account ID or usage, and remembers the choice', async () => {
    const { el, unmount } = mount(AccountList)
    await settle()
    const segments = [...el.querySelectorAll<HTMLButtonElement>('[aria-label="Sort accounts by"] button')]
    expect(segments.map((b) => b.textContent?.trim())).toEqual(['Name', 'Account ID', 'Usage'])
    segments[1]!.click()
    await settle()
    expect(useSettingsStore().settings.global.sortMode).toBe('id')
    expect(segments.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    unmount()
  })

  it('says how old the list is', async () => {
    const { el, unmount } = mount(AccountList)
    const id = 'https://a.awsapps.com/start'
    const aws = useAwsStore()
    aws.sessions = [{ id, name: 'acme', startUrl: id, ssoRegion: 'eu-west-1', token: { status: 'valid' }, canSignIn: true, loginCommand: '' } satisfies SessionInfo]
    useSettingsStore().setAccountsCache(id, [{ accountId: '111111111111', accountName: 'app', roles: [] }], new Date(Date.now() - 12.5 * 60_000))
    await settle()
    const updated = el.querySelector('.aws-container__header')?.textContent ?? ''
    expect(updated).toContain('Updated 12 min ago')
    unmount()
  })
})
