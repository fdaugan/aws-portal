/** Console services offered in the service pickers. `path` is relative to the console host. */
export interface ServiceEntry {
  id: string
  label: string
  path: string
  /** Global services ignore the region (no regional host, no region parameter). */
  global?: boolean
}

export const SERVICES: ServiceEntry[] = [
  { id: 'apigateway', label: 'API Gateway', path: 'apigateway/main/apis' },
  { id: 'athena', label: 'Athena', path: 'athena/home' },
  { id: 'bedrock', label: 'Bedrock', path: 'bedrock/home' },
  { id: 'billing', label: 'Billing and Cost Management', path: 'billing/home', global: true },
  { id: 'cloudformation', label: 'CloudFormation', path: 'cloudformation/home' },
  { id: 'cloudfront', label: 'CloudFront', path: 'cloudfront/v4/home', global: true },
  { id: 'cloudtrail', label: 'CloudTrail', path: 'cloudtrail/home' },
  { id: 'cloudwatch', label: 'CloudWatch', path: 'cloudwatch/home' },
  { id: 'codepipeline', label: 'CodePipeline', path: 'codesuite/codepipeline/pipelines' },
  { id: 'config', label: 'Config', path: 'config/home' },
  { id: 'costexplorer', label: 'Cost Explorer', path: 'costmanagement/home', global: true },
  { id: 'dynamodb', label: 'DynamoDB', path: 'dynamodbv2/home' },
  { id: 'ec2', label: 'EC2', path: 'ec2/home' },
  { id: 'ecr', label: 'ECR', path: 'ecr/home' },
  { id: 'ecs', label: 'ECS', path: 'ecs/v2/home' },
  { id: 'eks', label: 'EKS', path: 'eks/home' },
  { id: 'eventbridge', label: 'EventBridge', path: 'events/home' },
  { id: 'glue', label: 'Glue', path: 'glue/home' },
  { id: 'guardduty', label: 'GuardDuty', path: 'guardduty/home' },
  { id: 'iam', label: 'IAM', path: 'iam/home', global: true },
  { id: 'identitycenter', label: 'IAM Identity Center', path: 'singlesignon/home' },
  { id: 'kms', label: 'KMS', path: 'kms/home' },
  { id: 'lambda', label: 'Lambda', path: 'lambda/home' },
  { id: 'organizations', label: 'Organizations', path: 'organizations/v2/home', global: true },
  { id: 'rds', label: 'RDS', path: 'rds/home' },
  { id: 'route53', label: 'Route 53', path: 'route53/v2/home', global: true },
  { id: 's3', label: 'S3', path: 's3/home' },
  { id: 'secretsmanager', label: 'Secrets Manager', path: 'secretsmanager/home' },
  { id: 'securityhub', label: 'Security Hub', path: 'securityhub/home' },
  { id: 'sns', label: 'SNS', path: 'sns/v3/home' },
  { id: 'sqs', label: 'SQS', path: 'sqs/v3/home' },
  { id: 'ssm', label: 'Systems Manager', path: 'systems-manager/home' },
  { id: 'stepfunctions', label: 'Step Functions', path: 'states/home' },
  { id: 'vpc', label: 'VPC', path: 'vpcconsole/home' },
]

export function findService(id: string): ServiceEntry | undefined {
  return SERVICES.find((s) => s.id === id)
}
