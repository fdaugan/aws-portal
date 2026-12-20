import { describe, expect, it } from 'vitest'
import { SERVICES } from '../../shared/services.ts'
import { ICON_SVG, iconFile } from '../test-utils/icons.ts'
import {
  awsIconLabel,
  isAwsIconFile,
  isSvgDocument,
  MAX_ICON_BYTES,
  readAwsIcons,
  SERVICE_ICON_FILES,
  serviceOfLink,
} from './service-icons.ts'

describe('service icons', () => {
  it('names an icon for every service of the catalog, and only those', () => {
    expect(Object.keys(SERVICE_ICON_FILES).sort()).toEqual(SERVICES.map((s) => s.id).sort())
    for (const name of Object.values(SERVICE_ICON_FILES)) expect(isAwsIconFile(name)).toBe(true)
    expect(SERVICE_ICON_FILES.s3).toBe('Arch_Amazon-Simple-Storage-Service_16.svg')
    expect(SERVICE_ICON_FILES.billing).toBe('Arch-Category_Cloud-Financial-Management_16.svg')
  })

  it('finds the service of a link by its id or the start of its console path', () => {
    const id = (service: string) => serviceOfLink(service)?.id
    expect(id('s3')).toBe('s3')
    expect(id('dynamodbv2/home#tables')).toBe('dynamodb')
    expect(id('cloudwatch/home?region=eu-west-1#logsV2:')).toBe('cloudwatch')
    expect(id('s3?bucket=logs')).toBe('s3')
    expect(id('ec2#Instances')).toBe('ec2')
    expect(id('/lambda/home')).toBe('lambda')
    expect(id('codesuite/codepipeline/pipelines/release/view')).toBe('codepipeline')
    expect(id('codesuite/codebuild/projects')).toBeUndefined()
    expect(id('sagemaker/home')).toBeUndefined()
    expect(id('')).toBeUndefined()
  })

  it('gives every service of the catalog its own console path start', () => {
    expect(SERVICES.map((s) => serviceOfLink(s.path)?.id)).toEqual(SERVICES.map((s) => s.id))
  })

  it('tells an SVG document from other text', () => {
    expect(isSvgDocument(ICON_SVG)).toBe(true)
    expect(isSvgDocument('<svg width="24" xmlns="http://www.w3.org/2000/svg"></svg>')).toBe(true)
    expect(isSvgDocument('\uFEFF<?xml version="1.0"?>\n<!-- AWS -->\n<svg>')).toBe(true)
    expect(isSvgDocument('<html><script>alert(1)</script></html>')).toBe(false)
    expect(isSvgDocument('<svgx>')).toBe(false)
  })

  it('stays fast on a file of many comments and no svg element', () => {
    const start = performance.now()
    expect(isSvgDocument(`${'<!--a-->'.repeat(30)}<x>`)).toBe(false)
    expect(performance.now() - start).toBeLessThan(100)
  })

  it('tells the file names of the 16-pixel service and category icons', () => {
    for (const name of [
      'Arch_Amazon-FSx_16.svg',
      'Arch-Category_Storage_16.svg',
      'Arch_AWS-Elemental-Appliances-&-Software_16.svg',
      'Arch_AWS-Marketplace_Dark_16.svg',
    ])
      expect(isAwsIconFile(name)).toBe(true)
    for (const name of ['Arch_Amazon-FSx_32.svg', '._Arch_Amazon-FSx_16.svg', 'Arch_Amazon-FSx_16.png', 'Res_Amazon-S3_Bucket_48.svg'])
      expect(isAwsIconFile(name)).toBe(false)
  })

  it('names an icon after its file, readably', () => {
    expect(awsIconLabel('Arch_Amazon-Simple-Storage-Service_16.svg')).toBe('Amazon Simple Storage Service')
    expect(awsIconLabel('Arch-Category_Cloud-Financial-Management_16.svg')).toBe('Cloud Financial Management (category)')
    expect(awsIconLabel('Arch_AWS-Marketplace_Dark_16.svg')).toBe('AWS Marketplace Dark')
  })

  it('reads every AWS icon from the package folder, wherever it is', async () => {
    const loaded = await readAwsIcons([
      iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/16/Arch_Amazon-Simple-Storage-Service_16.svg'),
      iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg'),
      iconFile('Icon-package_test/Category-Icons_test/Arch-Category_16/Arch-Category_Cloud-Financial-Management_16.svg'),
      iconFile('Icon-package_test/Architecture-Service-Icons_test/Arch_Storage/16/Arch_Amazon-FSx_16.svg'),
      iconFile('Icon-package_test/.DS_Store', 'not an icon'),
    ])
    expect(loaded).toEqual({
      source: 'Icon-package_test',
      icons: {
        'Arch_Amazon-Simple-Storage-Service_16.svg': ICON_SVG,
        'Arch-Category_Cloud-Financial-Management_16.svg': ICON_SVG,
        'Arch_Amazon-FSx_16.svg': ICON_SVG,
      },
    })
  })

  it('keeps the first of two files with the same name', async () => {
    const other = ICON_SVG.replace('<rect', '<circle')
    const loaded = await readAwsIcons([iconFile('a/Arch_AWS-Lambda_16.svg'), iconFile('a/b/Arch_AWS-Lambda_16.svg', other)])
    expect(loaded.icons).toEqual({ 'Arch_AWS-Lambda_16.svg': ICON_SVG })
  })

  it('skips files that are not SVG documents or are over 32 KB', async () => {
    const big = ICON_SVG.replace('</svg>', `<!--${'x'.repeat(MAX_ICON_BYTES)}--></svg>`)
    const loaded = await readAwsIcons([
      iconFile('p/Arch_AWS-Lambda_16.svg', '<html><script>alert(1)</script></html>'),
      iconFile('p/Arch_Amazon-EC2_16.svg', big),
      iconFile('p/Arch_Amazon-API-Gateway_16.svg', '<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg"></svg>'),
    ])
    expect(Object.keys(loaded.icons)).toEqual(['Arch_Amazon-API-Gateway_16.svg'])
  })

  it('finds no icon in a folder without the package', async () => {
    expect(await readAwsIcons([iconFile('Downloads/photo.png', 'x')])).toEqual({ source: 'Downloads', icons: {} })
  })
})
