import { afterEach, describe, expect, it } from 'vitest'
import { useAwsStore } from '../stores/aws.ts'
import { mount, settle } from '../test-utils/mount.ts'
import OrgProgress from './OrgProgress.vue'

describe('OrgProgress', () => {
  afterEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('says which step runs and, while walking the OUs, how far it is', async () => {
    const { el, unmount } = mount(OrgProgress)
    const aws = useAwsStore()
    await settle()
    expect(el.textContent?.trim()).toBe('')

    aws.orgProgress = { step: 'discover' }
    await settle()
    expect(el.querySelector('[role="status"]')?.textContent).toContain(
      'Finding the management account and the Identity Center delegated administrator',
    )
    expect(el.querySelector('[role="progressbar"]')).not.toBeNull()

    aws.orgProgress = { step: 'paths' }
    await settle()
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Reading the OU paths')

    aws.orgProgress = { step: 'paths', ousRead: 12, ousLeft: 8, accounts: 140 }
    await settle()
    expect(el.textContent).toContain('12 OUs read, 8 to go · 140 accounts placed')
    expect(el.querySelector('[role="status"] + span')?.classList.contains('ms-1')).toBe(true)
    unmount()
  })

  it('keeps only the counts in its compact form', async () => {
    const { el, unmount } = mount(OrgProgress, { compact: true })
    useAwsStore().orgProgress = { step: 'paths', ousRead: 1, ousLeft: 1, accounts: 1 }
    await settle()
    expect(el.textContent).toContain('1 OU read, 1 to go · 1 account placed')
    expect(el.textContent).not.toContain('Reading the OU paths')
    unmount()
  })
})
