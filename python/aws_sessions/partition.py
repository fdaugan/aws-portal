"""AWS partitions and their sign-in, console and Organizations endpoints."""

from __future__ import annotations

from dataclasses import dataclass


def partition_for_region(region: str) -> str:
    if region.startswith("cn-"):
        return "aws-cn"
    if region.startswith("us-gov-"):
        return "aws-us-gov"
    return "aws"


_ENDPOINTS = {
    "aws": ("signin.aws.amazon.com", "console.aws.amazon.com", "us-east-1"),
    "aws-cn": ("signin.amazonaws.cn", "console.amazonaws.cn", "cn-northwest-1"),
    "aws-us-gov": ("signin.amazonaws-us-gov.com", "console.amazonaws-us-gov.com", "us-gov-west-1"),
}


@dataclass(frozen=True)
class PartitionEndpoints:
    federation: str
    logout: str
    console_host: str
    org_region: str

    def regional_console_host(self, region: str) -> str:
        return f"{region}.{self.console_host}"


def endpoints_for(partition: str) -> PartitionEndpoints:
    signin, console, org_region = _ENDPOINTS[partition]
    return PartitionEndpoints(
        federation=f"https://{signin}/federation",
        logout=f"https://{signin}/oauth?Action=logout",
        console_host=console,
        org_region=org_region,
    )
