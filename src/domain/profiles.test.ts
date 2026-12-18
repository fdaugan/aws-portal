import { describe, expect, it } from 'vitest'
import type { ConfigProfile, SessionInfo } from '../../shared/api-types.ts'
import { buildAccountViews } from './listing.ts'
import { planProfiles, profileBlock, profileName } from './profiles.ts'
import { emptySession } from './settings-schema.ts'

const session = (patch: Partial<SessionInfo> = {}): SessionInfo => ({
  id: 'https://acme.awsapps.com/start',
  name: 'acme',
  startUrl: 'https://acme.awsapps.com/start#/',
  ssoRegion: 'eu-west-1',
  token: { status: 'valid' },
  canSignIn: true,
  loginCommand: '',
  ssoSession: 'acme',
  ...patch,
})
const s = { ...emptySession(), accounts: { '111111111111': { alias: 'Payments (prod) é' } } }
const [pay, web] = buildAccountViews(
  [
    { accountId: '111111111111', accountName: 'pay', roles: ['Admin'] },
    { accountId: '222222222222', accountName: 'web', roles: ['Admin', 'ReadOnly'] },
  ],
  s,
  { id: 'https://acme.awsapps.com/start', name: 'acme' },
)

describe('profileName', () => {
  it('joins the display name and the role in lower case, keeping only safe characters', () => {
    expect(profileName('Payments (prod) é', 'AdministratorAccess')).toBe('payments-prod-e.administratoraccess')
  })
})

describe('profileBlock', () => {
  it('points at the sso-session section, with the region when there is one', () => {
    expect(profileBlock({ name: 'web.admin', session: session(), accountId: '222222222222', roleName: 'Admin', region: 'eu-west-3' })).toBe(
      ['[profile web.admin]', 'sso_session = acme', 'sso_account_id = 222222222222', 'sso_role_name = Admin', 'region = eu-west-3', ''].join('\n'),
    )
  })
  it('leaves out a region that is not a region name', () => {
    const block = profileBlock({ name: 'x', session: session(), accountId: '1', roleName: 'R', region: 'eu-west-1\n[profile default]' })
    expect(block).toBe(['[profile x]', 'sso_session = acme', 'sso_account_id = 1', 'sso_role_name = R', ''].join('\n'))
  })
  it('carries the start URL and region of a session without sso-session section', () => {
    const legacy = session({ ssoSession: undefined, startUrl: 'https://old.awsapps.com/start', ssoRegion: 'us-east-1' })
    expect(profileBlock({ name: 'x', session: legacy, accountId: '1', roleName: 'R' })).toBe(
      ['[profile x]', 'sso_start_url = https://old.awsapps.com/start', 'sso_region = us-east-1', 'sso_account_id = 1', 'sso_role_name = R', ''].join('\n'),
    )
  })
})

describe('planProfiles', () => {
  it('names a profile already in the config for the same account and role instead of repeating it', () => {
    const existing: ConfigProfile[] = [{ name: 'my-web', sessionId: 'https://acme.awsapps.com/start', accountId: '222222222222', roleName: 'ReadOnly' }]
    const [plan] = planProfiles([{ view: web!, roleName: 'ReadOnly' }], [session()], existing, () => undefined)
    expect(plan).toMatchObject({ existing: 'my-web' })
    expect(plan!.block).toBeUndefined()
  })
  it('never reuses the name of another profile, in the config or in the same list', () => {
    const existing: ConfigProfile[] = [{ name: 'web.admin' }, { name: 'web.admin-2', accountId: '999999999999', roleName: 'Admin' }]
    const plans = planProfiles(
      [
        { view: web!, roleName: 'Admin' },
        { view: { ...web!, account: { ...web!.account, accountId: '333333333333' } }, roleName: 'Admin' },
      ],
      [session()],
      existing,
      () => 'eu-west-1',
    )
    expect(plans.map((p) => p.name)).toEqual(['web.admin-3', 'web.admin-4'])
    expect(plans[0]!.block).toContain('region = eu-west-1')
  })
  it('skips an account whose session is not known', () => {
    expect(planProfiles([{ view: pay!, roleName: 'Admin' }], [], [], () => undefined)).toEqual([])
  })
})
