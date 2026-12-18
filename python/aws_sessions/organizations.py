"""AWS Organizations: the management account, the Identity Center delegated administrator, the OU tree."""

from __future__ import annotations

from collections import deque
from collections.abc import Callable

IDENTITY_CENTER_PRINCIPAL = "sso.amazonaws.com"


def describe_management_account_id(org) -> str:
    """Works from any member account of the organization."""
    account_id = ((org.describe_organization() or {}).get("Organization") or {}).get("MasterAccountId")
    if not account_id:
        raise ValueError("DescribeOrganization returned no management account")
    return account_id


def _pages(fn, items_key: str, **kwargs):
    next_token = None
    while True:
        page = fn(**kwargs, **({"NextToken": next_token} if next_token else {})) or {}
        yield from page.get(items_key) or []
        next_token = page.get("NextToken")
        if not next_token:
            return


def find_delegated_admin(org, service_principal: str = IDENTITY_CENTER_PRINCIPAL) -> str | None:
    """Needs management-account (or delegated) permissions."""
    for admin in _pages(org.list_delegated_administrators, "DelegatedAdministrators", ServicePrincipal=service_principal):
        if admin.get("Id"):
            return admin["Id"]
    return None


def walk_ou_paths(org, on_progress: Callable[[dict], None] | None = None) -> dict[str, str]:
    """Walk the organization tree breadth-first, one call at a time (Organizations throttles hard)."""
    roots = (org.list_roots() or {}).get("Roots") or []
    if not roots or not roots[0].get("Id"):
        return {}
    paths: dict[str, str] = {}
    queue = deque([(roots[0]["Id"], roots[0].get("Name") or "Root")])
    ous_read = 0
    while queue:
        parent_id, path = queue.popleft()
        for account in _pages(org.list_accounts_for_parent, "Accounts", ParentId=parent_id):
            if account.get("Id"):
                paths[account["Id"]] = path
        for ou in _pages(org.list_organizational_units_for_parent, "OrganizationalUnits", ParentId=parent_id):
            if ou.get("Id"):
                queue.append((ou["Id"], f"{path}/{ou.get('Name') or ou['Id']}"))
        ous_read += 1
        if on_progress:
            on_progress({"ousRead": ous_read, "ousLeft": len(queue), "accounts": len(paths)})
    return paths
