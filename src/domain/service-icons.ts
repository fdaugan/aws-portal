import { findService, SERVICES, type ServiceEntry } from '../../shared/services.ts'

/**
 * The icon of each catalog service, by its file name in AWS's Architecture Icons package (the 16-pixel SVG). The
 * icons are AWS's and don't come with this app: each user downloads their own copy of the package. Billing and
 * Cost Management has no service icon there; it gets the Cloud Financial Management category icon.
 */
export const SERVICE_ICON_FILES: Readonly<Record<string, string>> = {
  apigateway: 'Arch_Amazon-API-Gateway_16.svg',
  athena: 'Arch_Amazon-Athena_16.svg',
  bedrock: 'Arch_Amazon-Bedrock_16.svg',
  billing: 'Arch-Category_Cloud-Financial-Management_16.svg',
  cloudformation: 'Arch_AWS-CloudFormation_16.svg',
  cloudfront: 'Arch_Amazon-CloudFront_16.svg',
  cloudtrail: 'Arch_AWS-CloudTrail_16.svg',
  cloudwatch: 'Arch_Amazon-CloudWatch_16.svg',
  codepipeline: 'Arch_AWS-CodePipeline_16.svg',
  config: 'Arch_AWS-Config_16.svg',
  costexplorer: 'Arch_AWS-Cost-Explorer_16.svg',
  dynamodb: 'Arch_Amazon-DynamoDB_16.svg',
  ec2: 'Arch_Amazon-EC2_16.svg',
  ecr: 'Arch_Amazon-Elastic-Container-Registry_16.svg',
  ecs: 'Arch_Amazon-Elastic-Container-Service_16.svg',
  eks: 'Arch_Amazon-Elastic-Kubernetes-Service_16.svg',
  eventbridge: 'Arch_Amazon-EventBridge_16.svg',
  glue: 'Arch_AWS-Glue_16.svg',
  guardduty: 'Arch_Amazon-GuardDuty_16.svg',
  iam: 'Arch_AWS-Identity-and-Access-Management_16.svg',
  identitycenter: 'Arch_AWS-IAM-Identity-Center_16.svg',
  kms: 'Arch_AWS-Key-Management-Service_16.svg',
  lambda: 'Arch_AWS-Lambda_16.svg',
  organizations: 'Arch_AWS-Organizations_16.svg',
  rds: 'Arch_Amazon-RDS_16.svg',
  route53: 'Arch_Amazon-Route-53_16.svg',
  s3: 'Arch_Amazon-Simple-Storage-Service_16.svg',
  secretsmanager: 'Arch_AWS-Secrets-Manager_16.svg',
  securityhub: 'Arch_AWS-Security-Hub_16.svg',
  sns: 'Arch_Amazon-Simple-Notification-Service_16.svg',
  sqs: 'Arch_Amazon-Simple-Queue-Service_16.svg',
  ssm: 'Arch_AWS-Systems-Manager_16.svg',
  stepfunctions: 'Arch_AWS-Step-Functions_16.svg',
  vpc: 'Arch_Amazon-Virtual-Private-Cloud_16.svg',
}

/** The largest icon kept; the largest 16-pixel SVG of the July 2026 package is 7 KB. */
export const MAX_ICON_BYTES = 32768

// An optional BOM, XML declaration and comments, then the svg element. A comment's text can't run past "-->", so
// back-to-back comments match one way only and a crafted file can't make the check take exponential time.
const SVG_DOCUMENT = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--(?:[^-]|-(?!->))*-->\s*)*<svg[\s>]/

/** Whether `text` is an SVG document (it is only ever shown as an image, never put into the page as markup). */
export function isSvgDocument(text: string): boolean {
  return SVG_DOCUMENT.test(text)
}

/** The start of a console path that tells its service: its first part, or two under the shared `codesuite/`. */
function pathStart(path: string): string {
  const parts = path.split(/[?#]/, 1)[0]!.replace(/^\/+/, '').split('/')
  return (parts[0] === 'codesuite' ? parts.slice(0, 2) : parts.slice(0, 1)).join('/')
}

/** The catalog service a link opens: by its service id, else by the start of its console path. */
export function serviceOfLink(service: string): ServiceEntry | undefined {
  const byId = findService(service)
  if (byId) return byId
  const start = pathStart(service)
  return start ? SERVICES.find((s) => pathStart(s.path) === start) : undefined
}

/** Icons read from a folder or downloaded: the package's name, and each icon's SVG text by its file name. */
export interface LoadedIcons {
  source?: string
  icons: Record<string, string>
}

/** An account icon that is one of AWS's: `aws:<file name>`. */
export const AWS_ICON_PREFIX = 'aws:'

const AWS_ICON_FILE = /^Arch(-Category)?_[A-Za-z0-9&_-]+_16\.svg$/

/** Whether a file name is that of a 16-pixel service or category icon of AWS's package. */
export function isAwsIconFile(name: string): boolean {
  return AWS_ICON_FILE.test(name)
}

/** An icon's readable name, from its file name: `Arch-Category_Cloud-Financial-Management_16.svg` → `Cloud Financial Management (category)`. */
export function awsIconLabel(fileName: string): string {
  const category = fileName.startsWith('Arch-Category_')
  const name = fileName
    .replace(/^Arch(-Category)?_/, '')
    .replace(/_16\.svg$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
  return category ? `${name} (category)` : name
}

/** The AWS icons among the files of a picked folder, wherever they are in it; the first file of a name wins. */
export async function readAwsIcons(files: Iterable<File>): Promise<LoadedIcons> {
  const icons: Record<string, string> = {}
  let source: string | undefined
  let first = true
  for (const file of files) {
    if (first) {
      source = file.webkitRelativePath.split('/')[0] || undefined
      first = false
    }
    if (!isAwsIconFile(file.name) || Object.hasOwn(icons, file.name) || file.size > MAX_ICON_BYTES) continue
    const text = await file.text()
    if (isSvgDocument(text)) icons[file.name] = text
  }
  return { ...(source ? { source } : {}), icons }
}
