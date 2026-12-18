import { h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VApp } from 'vuetify/components'
import { mount, settle } from '../test-utils/mount.ts'
import { stubScreen } from '../test-utils/screen.ts'
import AwsTopNav from './AwsTopNav.vue'

const Page = { render: () => h(VApp, () => h(AwsTopNav)) }
const toggle = () => document.querySelector('.aws-top-nav [aria-label$=" navigation"]')

describe('AwsTopNav', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('has no navigation toggle, the toolbar has it', async () => {
    for (const wide of [false, true]) {
      stubScreen(wide)
      const page = mount(Page)
      await settle()
      expect(toggle(), wide ? 'wide' : 'narrow').toBeNull()
      page.unmount()
    }
  })

  it('follows the page theme: light by default', async () => {
    stubScreen(true)
    const page = mount(Page)
    await settle()
    const bar = document.querySelector('.aws-top-nav')!
    expect(bar.classList).not.toContain('v-theme--dark')
    expect(bar.classList).toContain('bg-top-nav')
    page.unmount()
  })
})
