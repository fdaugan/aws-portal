/**
 * Header carrying the browser's access key. Not a cookie: cookies are shared by every port of 127.0.0.1, so any
 * other local web server the browser visited would receive it.
 */
export const ACCESS_KEY_HEADER = 'x-aws-sessions-key'

/** Types shared by the local server and the browser app. */

export type SessionId = string // normalised SSO start URL
export type TokenStatus = 'valid' | 'expired' | 'missing'

export interface SessionInfo {
  id: SessionId
  name: string
  startUrl: string
  ssoRegion: string
  /** renewable: the CLI's sso-session sign-in, whose hourly access token renews itself while the Identity Center session lasts. */
  token: { status: TokenStatus; expiresAt?: string; renewable?: boolean }
  canSignIn: boolean
  loginCommand: string
  /** The `[sso-session …]` section of this session, when it has one (not a legacy profile's sign-in). */
  ssoSession?: string
}

/** A profile of the AWS config: its name, and for an SSO profile its session, account and role. */
export interface ConfigProfile {
  name: string
  sessionId?: SessionId
  accountId?: string
  roleName?: string
}

export interface AccountWithRoles {
  accountId: string
  accountName: string
  emailAddress?: string
  roles: string[]
}

export interface RoleRef {
  accountId: string
  roleName: string
}

export interface RoleRequest extends RoleRef {
  sessionId: SessionId
}

export interface ConsoleRequest extends RoleRequest {
  region?: string
  service?: string
  logoutFirst?: boolean
}

export interface ConsoleResponse {
  /** Federation sign-in URL. */
  url: string
  /** Present when a sign-out was asked for: open it first, then `url`, in the same tab. */
  logoutUrl?: string
}

export interface RoleCredentials {
  accessKeyId: string
  secretAccessKey: string
  sessionToken: string
  expiration: string
}

export interface OrgDiscoverRequest {
  sessionId: SessionId
  candidates: RoleRef[]
  preferredRoleName?: string
}

export interface OrgDiscoverResult {
  managementAccountId: string
  delegatedIdentityCenterAccountId: string
  delegatedDetected: boolean
  /** Why the delegated administrator could not be looked up, when it could not. */
  delegatedError?: string
}

export type OrgPathsRequest = RoleRequest
/** The Identity Center user behind a session, as AWS names it in the sessions of its roles. */
export interface WhoamiResult {
  userName: string
}
/** AWS's icon package, as the local server downloaded it: its name, and each 16-pixel icon's SVG text by file name. */
export interface AwsIconPackage {
  source: string
  icons: Record<string, string>
}
export type OrgPaths = Record<string, string> // accountId -> "Root/Prod/Data"
/** How far the walk of the organization is: OUs read (the root included), OUs found but not read yet, accounts placed. */
export interface OrgPathsProgress {
  ousRead: number
  ousLeft: number
  accounts: number
}
/** One line of the streamed answer of POST /api/org/paths (application/x-ndjson). */
export type OrgPathsLine = { progress: OrgPathsProgress } | { result: OrgPaths } | { error: ApiErrorBody }

export type ErrorCode =
  | 'LOCKED'
  | 'FORBIDDEN_HOST'
  | 'FORBIDDEN_ORIGIN'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'BAD_REQUEST'
  | 'UNKNOWN_SESSION'
  | 'TOKEN_MISSING'
  | 'TOKEN_EXPIRED'
  | 'LOGIN_UNAVAILABLE'
  | 'ORG_DISCOVERY_FAILED'
  | 'AWS_ERROR'
  | 'INTERNAL'

export interface ApiErrorBody {
  code: ErrorCode
  message: string
}
