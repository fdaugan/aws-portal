import { describe, expect, it } from 'vitest'
import { cleanLinks, normalizeLink, parseConsoleUrl } from './links.ts'

describe('parseConsoleUrl', () => {
  it('takes the path and the region of a console URL', () => {
    expect(parseConsoleUrl('https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#dashboards:name=Prod')).toEqual({
      service: 'cloudwatch/home#dashboards:name=Prod',
      region: 'eu-west-1',
    })
  })
  it('prefers the region parameter to the host, and keeps the other parameters', () => {
    expect(parseConsoleUrl('https://us-east-1.console.aws.amazon.com/s3/buckets/logs?region=eu-west-3&bucketType=general')).toEqual({
      service: 's3/buckets/logs?bucketType=general',
      region: 'eu-west-3',
    })
  })
  it('takes a global console URL without a region, and the other partitions', () => {
    expect(parseConsoleUrl('https://console.aws.amazon.com/iam/home#/roles')).toEqual({ service: 'iam/home#/roles' })
    expect(parseConsoleUrl('https://console.amazonaws-us-gov.com/ec2/home?region=us-gov-west-1')).toEqual({
      service: 'ec2/home',
      region: 'us-gov-west-1',
    })
  })
  it('takes a console URL of the multi-session console, whose host starts with the account', () => {
    expect(parseConsoleUrl('https://111111111111-ab12cd34.eu-west-3.console.aws.amazon.com/s3/buckets?region=eu-west-3')).toEqual({
      service: 's3/buckets',
      region: 'eu-west-3',
    })
    expect(parseConsoleUrl('https://111111111111-ab12cd34.us-east-1.console.aws.amazon.com/iam/home#/roles')).toEqual({
      service: 'iam/home#/roles',
      region: 'us-east-1',
    })
  })
  it('refuses anything else', () => {
    for (const text of ['cloudwatch/home', 'https://example.com/cloudwatch', 'http://console.aws.amazon.com/x', 'https://console.aws.amazon.com.evil.example/x']) {
      expect(parseConsoleUrl(text)).toBeUndefined()
    }
  })
})

describe('normalizeLink', () => {
  it('trims, turns a console URL into its path and region, and keeps a region chosen by hand', () => {
    expect(normalizeLink({ label: ' Logs ', service: ' https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#logsV2: ' })).toEqual({
      label: 'Logs',
      service: 'cloudwatch/home#logsV2:',
      region: 'eu-west-1',
    })
    expect(normalizeLink({ label: 'Logs', service: 'https://eu-west-1.console.aws.amazon.com/cloudwatch/home', region: 'eu-west-3', roleName: 'Admin' })).toEqual({
      label: 'Logs',
      service: 'cloudwatch/home',
      region: 'eu-west-3',
      roleName: 'Admin',
    })
  })
  it('refuses a link without label or page, or with a web address outside the console', () => {
    expect(normalizeLink({ label: '', service: 's3' })).toBeUndefined()
    expect(normalizeLink({ label: 'S3', service: ' ' })).toBeUndefined()
    expect(normalizeLink({ label: 'Doc', service: 'https://docs.aws.amazon.com/' })).toBeUndefined()
  })
})

describe('cleanLinks', () => {
  it('keeps the valid links of a stored list', () => {
    expect(cleanLinks([{ label: 'S3', service: 's3' }, { label: 1 }, 'x', { label: 'Bad', service: 'https://example.com' }])).toEqual([
      { label: 'S3', service: 's3' },
    ])
    expect(cleanLinks('nope')).toEqual([])
  })
})
