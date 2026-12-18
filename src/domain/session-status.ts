import type { SessionInfo } from '../../shared/api-types.ts'
import { formatRemaining } from './format.ts'

/** Under this much time left, a valid session is shown as about to expire. */
export const EXPIRES_SOON_MS = 30 * 60_000
/** The server renews an access token in the last 5 minutes before it expires; the page asks a minute into that. */
export const RECHECK_BEFORE_EXPIRY_MS = 4 * 60_000
const RECHECK_AFTER_EXPIRY_MS = 5000
/** setTimeout fires at once past 2^31-1 ms (24.8 days): far expiries are checked daily instead. */
const MAX_RECHECK_MS = 24 * 60 * 60_000

export interface SessionStatus {
  type: 'success' | 'warning' | 'error'
  text: string
}

export function sessionStatus(token: SessionInfo['token'], now: Date): SessionStatus {
  if (token.status === 'missing') return { type: 'error', text: 'Not signed in' }
  if (token.status === 'expired') return { type: 'warning', text: 'Expired' }
  // A sign-in that renews itself stays valid past its hourly access token: the time is in the tooltip.
  if (!token.expiresAt || token.renewable) return { type: 'success', text: 'Valid' }
  const left = Date.parse(token.expiresAt) - now.getTime()
  if (left < EXPIRES_SOON_MS) return { type: 'warning', text: `Expires in ${Math.max(0, Math.floor(left / 60_000))} min` }
  return { type: 'success', text: `Valid · ${formatRemaining(token.expiresAt, now)}` }
}

/**
 * In how many milliseconds to fetch the status again: once the server renews the access token, or else
 * just after it expires. Undefined when only a sign-in can change it.
 */
export function nextStatusCheck(token: SessionInfo['token'], now: Date): number | undefined {
  if (token.status !== 'valid' || !token.expiresAt) return undefined
  const left = Date.parse(token.expiresAt) - now.getTime()
  if (left > RECHECK_BEFORE_EXPIRY_MS) return Math.min(left - RECHECK_BEFORE_EXPIRY_MS, MAX_RECHECK_MS)
  if (left > 0) return left + RECHECK_AFTER_EXPIRY_MS
  return undefined
}

/** What the status means, for its tooltip. */
export function sessionStatusHint(token: SessionInfo['token'], now: Date): string {
  if (token.status === 'missing') return 'No AWS CLI sign-in was found for this session. Sign in to list its accounts.'
  if (token.status === 'expired') {
    return token.renewable
      ? 'This sign-in has ended and could not be renewed: your IAM Identity Center session is over. Sign in again.'
      : 'This sign-in has expired. Sign in again to list the accounts.'
  }
  if (!token.expiresAt) return 'This sign-in is valid.'
  const left = Math.max(0, Date.parse(token.expiresAt) - now.getTime())
  const inText = left < 60 * 60_000 ? `${Math.floor(left / 60_000)} min` : formatRemaining(token.expiresAt, now)
  const at = new Date(token.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return token.renewable
    ? `The access token of this sign-in expires in ${inText}, at ${at}. It is renewed automatically when next ` +
        'used, by this app and the AWS CLI, until your IAM Identity Center session ends ' +
        '(its length is set by your administrator, often 8 to 12 hours). If renewal fails, Sign in appears.'
    : `This sign-in expires in ${inText}, at ${at}. It cannot be renewed automatically: its profile sets ` +
        'sso_start_url itself instead of using an sso-session. You will need to sign in again then.'
}
