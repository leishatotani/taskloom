"""Jira Cloud REST v3 integration + an offline mock.

Two v3 non-negotiables handled here: the `description` must be Atlassian Document
Format (ADF), not a string; and the assignee must be set by `accountId`.
`get_jira_adapter()` returns RealJira when configured, else MockJira so the demo
never depends on the network being up.
"""
from __future__ import annotations

import base64
from typing import Optional, Protocol, runtime_checkable

import httpx

from app.config import settings


def text_to_adf(text: str) -> dict:
    """Minimal plain text -> Atlassian Document Format (required by Jira v3 `description`)."""
    paragraphs = [line for line in text.split("\n") if line.strip()] or [""]
    return {
        "type": "doc",
        "version": 1,
        "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": p}]}
            for p in paragraphs
        ],
    }


@runtime_checkable
class JiraAdapter(Protocol):
    def create_issue(
        self,
        summary: str,
        description: str,
        *,
        issue_type: str = "Task",
        assignee_account_id: Optional[str] = None,
        labels: Optional[list[str]] = None,
    ) -> dict:
        ...

    def link_issues(self, blocker_key: str, blocked_key: str) -> None:
        """Record that `blocker_key` must be done before `blocked_key`."""
        ...

    def assign_issue(self, key: str, account_id: Optional[str]) -> None:
        """Change the assignee of an existing ticket (None = unassigned)."""
        ...

    def find_account_id(self, query: str) -> Optional[str]:
        """Look up a Jira accountId from a name or email fragment."""
        ...


class MockJira:
    """Offline stand-in: hands out fake keys and records calls. Demo/test safety net."""

    def __init__(self, project_key: str = "DEMO"):
        self.project_key = project_key
        self.created: list[dict] = []
        self.links: list[tuple[str, str]] = []
        self.assigned: dict[str, Optional[str]] = {}

    def create_issue(self, summary, description, *, issue_type="Task",
                     assignee_account_id=None, labels=None) -> dict:
        n = len(self.created) + 1
        record = {
            "id": str(1000 + n),
            "key": f"{self.project_key}-{n}",
            "summary": summary,
            "issue_type": issue_type,
            "assignee_account_id": assignee_account_id,
            "labels": labels or [],
        }
        self.created.append(record)
        return {"id": record["id"], "key": record["key"]}

    def link_issues(self, blocker_key: str, blocked_key: str) -> None:
        self.links.append((blocker_key, blocked_key))

    def assign_issue(self, key: str, account_id: Optional[str]) -> None:
        self.assigned[key] = account_id

    def find_account_id(self, query: str) -> Optional[str]:
        return f"mock-account-{query.lower().replace(' ', '-')}" if query else None


class RealJira:
    """Jira Cloud REST v3 via API-token Basic auth."""

    def __init__(self, base_url=None, email=None, api_token=None, project_key=None,
                 client: Optional[httpx.Client] = None):
        self.base_url = (base_url or settings.jira_base_url).rstrip("/")
        self.email = email or settings.jira_email
        self.api_token = api_token or settings.jira_api_token
        self.project_key = project_key or settings.jira_project_key
        token = base64.b64encode(f"{self.email}:{self.api_token}".encode()).decode()
        self._headers = {
            "Authorization": f"Basic {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        self._client = client or httpx.Client(timeout=30.0)

    def create_issue(self, summary, description, *, issue_type="Task",
                     assignee_account_id=None, labels=None) -> dict:
        fields: dict = {
            "project": {"key": self.project_key},
            "issuetype": {"name": issue_type},
            "summary": summary,
            "description": text_to_adf(description),  # ADF, not a string
        }
        if assignee_account_id:
            fields["assignee"] = {"accountId": assignee_account_id}  # accountId, not username
        if labels:
            fields["labels"] = labels

        resp = self._client.post(
            f"{self.base_url}/rest/api/3/issue",
            headers=self._headers,
            json={"fields": fields},
        )
        if resp.status_code >= 300:
            # Surface Jira's actual reason (e.g. field-on-screen errors) instead of a bare status.
            raise RuntimeError(f"Jira {resp.status_code}: {resp.text[:500]}")
        data = resp.json()
        return {"id": data["id"], "key": data["key"]}

    def link_issues(self, blocker_key: str, blocked_key: str) -> None:
        """Create a 'Blocks' link: blocker_key blocks blocked_key."""
        resp = self._client.post(
            f"{self.base_url}/rest/api/3/issueLink",
            headers=self._headers,
            json={
                "type": {"name": "Blocks"},
                # Verified against a live Jira site: the issue in `inwardIssue` is the one that
                # "blocks"; the one in `outwardIssue` is "blocked by" it.
                "inwardIssue": {"key": blocker_key},
                "outwardIssue": {"key": blocked_key},
            },
        )
        if resp.status_code >= 300:
            raise RuntimeError(f"Jira link {resp.status_code}: {resp.text[:300]}")

    def assign_issue(self, key: str, account_id: Optional[str]) -> None:
        resp = self._client.put(f"{self.base_url}/rest/api/3/issue/{key}/assignee",
                                headers=self._headers, json={"accountId": account_id})
        if resp.status_code >= 300:
            raise RuntimeError(f"Jira assign {resp.status_code}: {resp.text[:300]}")

    def check(self) -> dict:
        """Verify the credentials and list the projects this account can create tickets in."""
        me = self._client.get(f"{self.base_url}/rest/api/3/myself", headers=self._headers)
        if me.status_code >= 300:
            raise RuntimeError(f"Jira said {me.status_code}: could not sign in with these credentials")
        pr = self._client.get(f"{self.base_url}/rest/api/3/project/search", headers=self._headers)
        projects = [{"key": p["key"], "name": p["name"]} for p in pr.json().get("values", [])] if pr.status_code < 300 else []
        return {"user": me.json().get("displayName", ""), "projects": projects}

    def find_account_id(self, query: str) -> Optional[str]:
        """Search users by name/email fragment and return the first accountId."""
        resp = self._client.get(
            f"{self.base_url}/rest/api/3/user/search",
            headers=self._headers,
            params={"query": query},
        )
        if resp.status_code >= 300:
            raise RuntimeError(f"Jira user search {resp.status_code}: {resp.text[:300]}")
        users = [u for u in resp.json() if u.get("accountType", "atlassian") == "atlassian"]
        return users[0]["accountId"] if users else None


def get_jira_adapter(cfg: Optional[dict] = None) -> JiraAdapter:
    """RealJira when fully configured, else MockJira (keeps the demo alive offline).

    `cfg` is a workspace's Jira settings: {base_url, email, token (plain), project_key}.
    Without it the legacy environment variables are used."""
    if cfg is None:
        cfg = {"base_url": settings.jira_base_url, "email": settings.jira_email,
               "token": settings.jira_api_token, "project_key": settings.jira_project_key}
    if cfg.get("base_url") and cfg.get("token") and cfg.get("email") and cfg.get("project_key"):
        return RealJira(base_url=cfg["base_url"], email=cfg["email"], api_token=cfg["token"],
                        project_key=cfg["project_key"])
    return MockJira(project_key=cfg.get("project_key") or "DEMO")
