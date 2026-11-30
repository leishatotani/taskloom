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


class MockJira:
    """Offline stand-in: hands out fake keys and records calls. Demo/test safety net."""

    def __init__(self, project_key: str = "DEMO"):
        self.project_key = project_key
        self.created: list[dict] = []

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


def get_jira_adapter() -> JiraAdapter:
    """RealJira when fully configured, else MockJira (keeps the demo alive offline)."""
    if settings.jira_base_url and settings.jira_api_token and settings.jira_email:
        return RealJira()
    return MockJira(project_key=settings.jira_project_key or "DEMO")
