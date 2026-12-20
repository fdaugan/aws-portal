import { describe, expect, it } from 'vitest'
import { cleanLinks, linkProblems, MAX_LINK_LABEL, MAX_LINK_PATH, normalizeLink, parseConsoleUrl } from './links.ts'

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

describe('linkProblems', () => {
  it('says what a link is missing, field by field', () => {
    expect(linkProblems({ label: '', service: 'vpc' })).toEqual({ label: 'Add a label: the name shown under the account.' })
    expect(linkProblems({ label: 'VPC', service: ' ' })).toEqual({ page: 'Choose a service, or type a console path or a console URL.' })
    expect(linkProblems({ label: 'x'.repeat(MAX_LINK_LABEL + 1), service: 'vpc' })).toEqual({
      label: `Shorten the label to ${MAX_LINK_LABEL} characters.`,
    })
    expect(linkProblems({ label: 'Docs', service: 'https://docs.aws.amazon.com/' })).toEqual({
      page: "This web address isn't an AWS console page: paste a console URL (https://…console.aws.amazon.com/…), or type a path.",
    })
    expect(linkProblems({ label: 'Long', service: 'x'.repeat(MAX_LINK_PATH + 1) })).toEqual({
      page: `Shorten the console page to ${MAX_LINK_PATH} characters.`,
    })
  })

  it('finds nothing in a usable link or an empty row, and agrees with what can be saved', () => {
    expect(linkProblems({ label: '', service: '' })).toEqual({})
    const rows = [
      { label: 'VPC', service: 'vpc' },
      { label: 'Logs', service: 'https://eu-west-1.console.aws.amazon.com/cloudwatch/home?region=eu-west-1#logsV2:' },
      { label: 'Root', service: 'https://console.aws.amazon.com/' },
      { label: '', service: 'vpc' },
      { label: 'Docs', service: 'https://docs.aws.amazon.com/' },
      { label: 'x'.repeat(MAX_LINK_LABEL + 1), service: 's3' },
    ]
    for (const row of rows) expect(Object.keys(linkProblems(row)).length === 0, JSON.stringify(row)).toBe(normalizeLink(row) !== undefined)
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
