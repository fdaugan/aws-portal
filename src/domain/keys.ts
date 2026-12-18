import type { RoleCredentials, RoleRef } from '../../shared/api-types.ts'

/** Same naming as the access portal's "Access keys" dialog. */
export function profileNameFor(ref: RoleRef): string {
  return `${ref.accountId}_${ref.roleName}`
}

export function formatEnvExports(c: RoleCredentials): string {
  return [
    `export AWS_ACCESS_KEY_ID="${c.accessKeyId}"`,
    `export AWS_SECRET_ACCESS_KEY="${c.secretAccessKey}"`,
    `export AWS_SESSION_TOKEN="${c.sessionToken}"`,
  ].join('\n')
}

export function formatCredentialsFile(c: RoleCredentials, profileName: string): string {
  return [
    `[${profileName}]`,
    `aws_access_key_id=${c.accessKeyId}`,
    `aws_secret_access_key=${c.secretAccessKey}`,
    `aws_session_token=${c.sessionToken}`,
  ].join('\n')
}
