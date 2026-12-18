import { describe, expect, it } from 'vitest'
import { formatCredentialsFile, formatEnvExports, profileNameFor } from './keys.ts'

const creds = { accessKeyId: 'AK', secretAccessKey: 'SK', sessionToken: 'ST', expiration: '2026-12-16T20:00:00.000Z' }

describe('key formats', () => {
  it('formats shell exports', () => {
    expect(formatEnvExports(creds)).toBe(
      'export AWS_ACCESS_KEY_ID="AK"\nexport AWS_SECRET_ACCESS_KEY="SK"\nexport AWS_SESSION_TOKEN="ST"',
    )
  })
  it('formats a credentials file profile', () => {
    expect(formatCredentialsFile(creds, profileNameFor({ accountId: '123456789012', roleName: 'Admin' }))).toBe(
      '[123456789012_Admin]\naws_access_key_id=AK\naws_secret_access_key=SK\naws_session_token=ST',
    )
  })
})
