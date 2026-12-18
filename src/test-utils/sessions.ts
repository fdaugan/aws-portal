import type { AccountWithRoles, SessionInfo } from '../../shared/api-types.ts'
import { useAwsStore } from '../stores/aws.ts'
import { useSettingsStore } from '../stores/settings.ts'

export const ACME_ID = 'https://acme.awsapps.com/start'
export const LEGACY_ID = 'https://legacy.awsapps.com/start'

export function fakeSession(id: string, name: string, status: 'valid' | 'expired' = 'valid'): SessionInfo {
  return { id, name, startUrl: id, ssoRegion: 'eu-west-1', token: { status }, canSignIn: true, loginCommand: `aws sso login --sso-session ${name}`, ssoSession: name }
}

export const ACME_ACCOUNTS: AccountWithRoles[] = [
  { accountId: '111111111111', accountName: 'acme-billing', roles: ['Admin', 'ReadOnly'] },
  { accountId: '222222222222', accountName: 'acme-web', roles: ['Admin'] },
]
export const LEGACY_ACCOUNTS: AccountWithRoles[] = [{ accountId: '999999999999', accountName: 'legacy-main', roles: ['Admin'] }]

/** Two sessions, acme selected, both lists read a few minutes ago; `all` turns the all-sessions list on. */
export function twoSessions(opts: { all?: boolean; legacy?: 'valid' | 'expired' } = {}) {
  const aws = useAwsStore()
  const settings = useSettingsStore()
  const recent = new Date(Date.now() - 5 * 60_000)
  aws.sessions = [fakeSession(ACME_ID, 'acme'), fakeSession(LEGACY_ID, 'legacy-corp', opts.legacy ?? 'valid')]
  settings.selectSession(ACME_ID)
  settings.setAccountsCache(ACME_ID, ACME_ACCOUNTS, recent)
  settings.setAccountsCache(LEGACY_ID, LEGACY_ACCOUNTS, recent)
  settings.session(ACME_ID).orgPaths = { fetchedAt: recent.toISOString(), byAccount: { '111111111111': 'Root/Prod' } }
  aws.accounts = ACME_ACCOUNTS
  settings.setGlobal({ allSessions: !!opts.all })
  return { aws, settings }
}
