import { h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VApp } from 'vuetify/components'
import { useAwsStore } from '../stores/aws.ts'
import { useViewStore } from '../stores/view.ts'
import { mount, settle } from '../test-utils/mount.ts'
import { stubScreen } from '../test-utils/screen.ts'
import AwsToolbar from './AwsToolbar.vue'
import SideNavigation from './SideNavigation.vue'

const Page = { render: () => h(VApp, () => [h(AwsToolbar), h(SideNavigation)]) }
const panelClose = () => document.querySelector<HTMLElement>('.aws-side-nav [aria-label="Close navigation"]')
const toolbarToggle = () => document.querySelector<HTMLElement>('.aws-toolbar__toggle')!
// A closed drawer stays in the page, out of reach: Vuetify makes it inert.
const panelOpen = () => !document.querySelector('.aws-side-nav-drawer')!.hasAttribute('inert')

describe('SideNavigation', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('closes completely on a wide screen and gives the focus to the toolbar toggle', async () => {
    stubScreen(true)
    const { unmount } = mount(Page)
    await settle()
    expect(panelOpen()).toBe(true)

    panelClose()!.click()
    await settle()
    expect(useViewStore().navigationOpen).toBe(false)
    expect(panelOpen()).toBe(false)
    expect(document.querySelector('.aws-side-nav-strip')).toBeNull()
    expect(document.activeElement).toBe(toolbarToggle())
    expect(toolbarToggle().getAttribute('aria-label')).toBe('Open navigation')

    toolbarToggle().click()
    await settle()
    expect(panelOpen()).toBe(true)
    unmount()
  })

  it('opens over the page on a narrow screen from the toolbar, and × gives the focus back', async () => {
    stubScreen(false)
    const { unmount } = mount(Page)
    await settle()
    expect(useViewStore().navigationOpen).toBe(false)
    expect(panelOpen()).toBe(false)

    toolbarToggle().click()
    await settle()
    expect(panelOpen()).toBe(true)

    panelClose()!.click()
    await settle()
    expect(useViewStore().navigationOpen).toBe(false)
    expect(panelOpen()).toBe(false)
    expect(document.activeElement).toBe(toolbarToggle())
    unmount()
  })

  it('names the session above Organization', async () => {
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
    await settle()
    expect(document.querySelector('.aws-side-nav__context')?.textContent?.trim()).toBe('acme')
    expect(document.querySelector('.aws-side-nav h2')?.textContent?.trim()).toBe('Organization')
    unmount()
  })
})
