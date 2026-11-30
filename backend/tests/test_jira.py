"""Tests for the Jira adapter: ADF conversion, MockJira, and the RealJira request body."""
import json

import httpx

from app.jira_client import MockJira, RealJira, text_to_adf


def test_text_to_adf():
    adf = text_to_adf("line one\nline two")
    assert adf["type"] == "doc"
    assert adf["version"] == 1
    assert len(adf["content"]) == 2
    assert adf["content"][0]["content"][0]["text"] == "line one"


def test_text_to_adf_handles_empty():
    adf = text_to_adf("")
    assert adf["content"][0]["content"][0]["text"] == ""


def test_mock_jira_creates_keys():
    jira = MockJira(project_key="DEMO")
    r1 = jira.create_issue("Task one", "desc")
    r2 = jira.create_issue("Task two", "desc", assignee_account_id="acc-1", labels=["frontend"])
    assert r1["key"] == "DEMO-1"
    assert r2["key"] == "DEMO-2"
    assert len(jira.created) == 2
    assert jira.created[1]["assignee_account_id"] == "acc-1"
    assert jira.created[1]["labels"] == ["frontend"]


def test_real_jira_builds_correct_request():
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization", "")
        captured["body"] = json.loads(request.content)
        return httpx.Response(201, json={"id": "10001", "key": "PROJ-1"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    jira = RealJira(
        base_url="https://example.atlassian.net",
        email="dev@example.com",
        api_token="token123",
        project_key="PROJ",
        client=client,
    )
    out = jira.create_issue("Build login", "Client-side validation", assignee_account_id="acc-9", labels=["backend"])

    assert out == {"id": "10001", "key": "PROJ-1"}
    assert captured["url"].endswith("/rest/api/3/issue")
    assert captured["auth"].startswith("Basic ")
    fields = captured["body"]["fields"]
    assert fields["project"]["key"] == "PROJ"
    assert fields["summary"] == "Build login"
    assert fields["description"]["type"] == "doc"          # ADF, not a plain string
    assert fields["assignee"]["accountId"] == "acc-9"      # accountId, not username
    assert fields["labels"] == ["backend"]


def test_real_jira_link_direction():
    """The blocker goes in `inwardIssue` (verified against a live Jira site)."""
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["body"] = json.loads(request.content)
        return httpx.Response(201)

    jira = RealJira(base_url="https://x.atlassian.net", email="a@b.c", api_token="t", project_key="K",
                    client=httpx.Client(transport=httpx.MockTransport(handler)))
    jira.link_issues(blocker_key="K-1", blocked_key="K-2")
    assert captured["url"].endswith("/rest/api/3/issueLink")
    assert captured["body"]["type"]["name"] == "Blocks"
    assert captured["body"]["inwardIssue"]["key"] == "K-1"
    assert captured["body"]["outwardIssue"]["key"] == "K-2"
