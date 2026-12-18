import { h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VApp } from 'vuetify/components'
import { useAwsStore } from '../stores/aws.ts'
import { useViewStore } from '../stores/view.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { stubScreen } from '../test-utils/screen.ts'
import AwsToolbar from './AwsToolbar.vue'

const Page = { render: () => h(VApp, () => h(AwsToolbar)) }
const toggle = () => document.querySelector<HTMLElement>('.aws-toolbar .aws-toolbar__toggle')!

describe('AwsToolbar', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('toggles the side panel and says so', async () => {
    stubScreen(true)
    const { unmount } = mount(Page)
    await settle()
    expect(toggle().getAttribute('aria-label')).toBe('Close navigation')
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(toggle().classList).toContain('aws-toolbar__toggle--open')

    toggle().click()
    await settle()
    expect(useViewStore().navigationOpen).toBe(false)
    expect(toggle().getAttribute('aria-label')).toBe('Open navigation')
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(toggle().classList).not.toContain('aws-toolbar__toggle--open')
    unmount()
  })

  it('shows where the list is and widens the filter from a crumb', async () => {
    stubScreen(true)
    const { unmount } = mount(Page)
    useAwsStore().sessions = [
      {
        id: 'https://acme.example/start',
        name: 'acme',
        startUrl: 'https://acme.example/start',
        ssoRegion: 'eu-west-1',
        token: { status: 'valid', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
        canSignIn: true,
        loginCommand: 'aws sso login --sso-session acme',
      },
    ]
    useViewStore().ouNode = 'Root/Prod'
    await settle()
    const crumbs = document.querySelector('.aws-toolbar .aws-breadcrumbs')!
    expect(crumbs.textContent!.trim()).toBe('AWS Sessions/acme/Accounts/Root/Prod')
    const separators = [...crumbs.querySelectorAll('.aws-breadcrumbs__separator')]
    expect(separators).toHaveLength(4)
    for (const s of separators) expect(s.getAttribute('aria-hidden')).toBe('true')
    expect(crumbs.querySelector('[aria-current="page"]')?.textContent).toBe('Prod')

    ;[...crumbs.querySelectorAll('a')].find((a) => a.textContent === 'Accounts')!.click()
    await settle()
    expect(useViewStore().ouNode).toBeUndefined()
    unmount()
  })
})
