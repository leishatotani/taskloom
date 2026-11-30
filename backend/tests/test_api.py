"""End-to-end API test of the walking skeleton (mock SLM + mock Jira, no external services)."""
import pytest
from fastapi.testclient import TestClient

from app.jira_client import MockJira
from app.main import app, jira_dep, slm_dep
from app.slm import MockSLMClient
from app.store import store

client = TestClient(app)


@pytest.fixture(autouse=True)
def _isolate():
    store.reset()
    app.dependency_overrides[slm_dep] = lambda: MockSLMClient()
    mock_jira = MockJira(project_key="DEMO")
    app.dependency_overrides[jira_dep] = lambda: mock_jira
    yield
    app.dependency_overrides.clear()


def test_full_flow():
    # create
    r = client.post("/api/prds", json={"title": "Auth", "content": "Build user auth"})
    assert r.status_code == 201
    pid = r.json()["id"]

    # extract -> 8 sample tasks, all unassigned
    r = client.post(f"/api/prds/{pid}/extract")
    assert r.status_code == 200
    view = r.json()
    assert len(view["tasks"]) == 8
    assert set(view["unassigned_task_ids"]) == {t["id"] for t in view["tasks"]}

    # allocate -> every task assigned (all roles are covered by the default team)
    view = client.post(f"/api/prds/{pid}/allocate").json()
    assert view["unassigned_task_ids"] == []
    assert all(a["developer_id"] for a in view["assignments"])
    loads = {load["developer_id"]: load["assigned_points"] for load in view["loads"]}
    assert loads["d1"] > 0 and loads["d2"] > 0  # 3 FE tasks split across the 2 FE devs

    # edit one assignment (human-in-the-loop)
    tid = view["tasks"][0]["id"]
    r = client.put(f"/api/prds/{pid}/assignments/{tid}", json={"developer_id": "d1"})
    assert r.status_code == 200
    edited = next(a for a in r.json()["assignments"] if a["task_id"] == tid)
    assert edited["developer_id"] == "d1"

    # approve -> a Jira issue per task
    view = client.post(f"/api/prds/{pid}/approve").json()
    assert view["approved"] is True
    assert len(view["jira"]) == 8
    assert all(j["key"].startswith("DEMO-") and j["error"] is None for j in view["jira"])


def test_extract_missing_prd():
    assert client.post("/api/prds/999/extract").status_code == 404


def test_allocate_before_extract():
    pid = client.post("/api/prds", json={"title": "X", "content": "y"}).json()["id"]
    assert client.post(f"/api/prds/{pid}/allocate").status_code == 400


def test_edit_unknown_developer():
    pid = client.post("/api/prds", json={"title": "X", "content": "y"}).json()["id"]
    client.post(f"/api/prds/{pid}/extract")
    tid = client.get(f"/api/prds/{pid}").json()["tasks"][0]["id"]
    r = client.put(f"/api/prds/{pid}/assignments/{tid}", json={"developer_id": "nope"})
    assert r.status_code == 400
