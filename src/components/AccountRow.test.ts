import { afterEach, describe, expect, it } from 'vitest'
import { buildAccountViews } from '../domain/listing.ts'
import { emptySession } from '../domain/settings-schema.ts'
import { mount, settle } from '../test-utils/mount.ts'
import AccountRow from './AccountRow.vue'

describe('AccountRow', () => {
  afterEach(() => localStorage.clear())

  it('gives its cut second line the full text as a title', async () => {
    const session = emptySession()
    session.accounts['111111111111'] = { alias: 'Payments', ouPathOverride: 'Root/Workloads/Payments/Production' }
    const [view] = buildAccountViews(
      [{ accountId: '111111111111', accountName: 'payments-production-eu-west-1-primary', roles: [] }],
      session,
      { id: 'https://acme.example/start', name: 'acme' },
    )
    const { el, unmount } = mount(AccountRow, { view })
    await settle()
    expect(el.querySelector('.aws-link--account')?.textContent?.trim()).toBe('Payments')
    const line = el.querySelector('.account-row__text .aws-small')!
    expect(line.getAttribute('title')).toBe(
      'payments-production-eu-west-1-primary · 111111111111 · Root/Workloads/Payments/Production',
    )
    unmount()
  })
})
