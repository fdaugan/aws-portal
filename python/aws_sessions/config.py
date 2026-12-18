"""Fixed addresses. Browser storage is tied to the origin, so these must not change."""

HOST = "127.0.0.1"
DEFAULT_PORT = 47820
DEV_PORT = 47821

DESCRIPTION = (
    "Starts AWS Sessions on http://127.0.0.1:47820: a local web page like the IAM Identity Center portal, "
    "using the SSO sessions of the AWS CLI. It prints an unlock link and opens it in the default browser."
)
