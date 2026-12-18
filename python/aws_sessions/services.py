"""Console services, as in shared/services.ts (a test keeps the two lists equal)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ServiceEntry:
    id: str
    label: str
    path: str  # relative to the console host
    global_: bool = False  # global services ignore the region


SERVICES = [
    ServiceEntry("apigateway", "API Gateway", "apigateway/main/apis"),
    ServiceEntry("athena", "Athena", "athena/home"),
    ServiceEntry("bedrock", "Bedrock", "bedrock/home"),
    ServiceEntry("billing", "Billing and Cost Management", "billing/home", True),
    ServiceEntry("cloudformation", "CloudFormation", "cloudformation/home"),
    ServiceEntry("cloudfront", "CloudFront", "cloudfront/v4/home", True),
    ServiceEntry("cloudtrail", "CloudTrail", "cloudtrail/home"),
    ServiceEntry("cloudwatch", "CloudWatch", "cloudwatch/home"),
    ServiceEntry("codepipeline", "CodePipeline", "codesuite/codepipeline/pipelines"),
    ServiceEntry("config", "Config", "config/home"),
    ServiceEntry("costexplorer", "Cost Explorer", "costmanagement/home", True),
    ServiceEntry("dynamodb", "DynamoDB", "dynamodbv2/home"),
    ServiceEntry("ec2", "EC2", "ec2/home"),
    ServiceEntry("ecr", "ECR", "ecr/home"),
    ServiceEntry("ecs", "ECS", "ecs/v2/home"),
    ServiceEntry("eks", "EKS", "eks/home"),
    ServiceEntry("eventbridge", "EventBridge", "events/home"),
    ServiceEntry("glue", "Glue", "glue/home"),
    ServiceEntry("guardduty", "GuardDuty", "guardduty/home"),
    ServiceEntry("iam", "IAM", "iam/home", True),
    ServiceEntry("identitycenter", "IAM Identity Center", "singlesignon/home"),
    ServiceEntry("kms", "KMS", "kms/home"),
    ServiceEntry("lambda", "Lambda", "lambda/home"),
    ServiceEntry("organizations", "Organizations", "organizations/v2/home", True),
    ServiceEntry("rds", "RDS", "rds/home"),
    ServiceEntry("route53", "Route 53", "route53/v2/home", True),
    ServiceEntry("s3", "S3", "s3/home"),
    ServiceEntry("secretsmanager", "Secrets Manager", "secretsmanager/home"),
    ServiceEntry("securityhub", "Security Hub", "securityhub/home"),
    ServiceEntry("sns", "SNS", "sns/v3/home"),
    ServiceEntry("sqs", "SQS", "sqs/v3/home"),
    ServiceEntry("ssm", "Systems Manager", "systems-manager/home"),
    ServiceEntry("stepfunctions", "Step Functions", "states/home"),
    ServiceEntry("vpc", "VPC", "vpcconsole/home"),
]


def find_service(service_id: str) -> ServiceEntry | None:
    return next((s for s in SERVICES if s.id == service_id), None)
