"""API tests for allocation methods, compare, plan, team CRUD, upload, portfolio, Jira assignment."""
import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient

from app.jira_client import MockJira
from app.main import app, jira_dep, slm_dep
from app.slm import MockSLMClient
from app.store import store

client = TestClient(app)
mock_jira = MockJira(project_key="DEMO")


@pytest.fixture(autouse=True)
def _isolate():
    global mock_jira
    store.reset()
    mock_jira = MockJira(project_key="DEMO")
    app.dependency_overrides[slm_dep] = lambda: MockSLMClient()
    app.dependency_overrides[jira_dep] = lambda: mock_jira
    yield
    app.dependency_overrides.clear()


def new_prd(title="P"):
    pid = client.post("/api/prds", json={"title": title, "content": "x"}).json()["id"]
    client.post(f"/api/prds/{pid}/extract")
    return pid


@pytest.mark.parametrize("method", ["optimal", "greedy", "round_robin", "random"])
def test_allocate_every_method(method):
    pid = new_prd()
    r = client.post(f"/api/prds/{pid}/allocate?method={method}")
    assert r.status_code == 200 and r.json()["method"] == method
    assert r.json()["unassigned_task_ids"] == []


def test_allocate_unknown_method_rejected():
    pid = new_prd()
    assert client.post(f"/api/prds/{pid}/allocate?method=magic").status_code == 422


def test_compare_lists_all_methods():
    pid = new_prd()
    rows = client.get(f"/api/prds/{pid}/compare").json()["methods"]
    assert {r["method"] for r in rows} == {"optimal", "greedy", "round_robin", "random"}
    opt = next(r for r in rows if r["method"] == "optimal")
    assert opt["over_capacity"] == 0


def test_plan_returns_sprints_and_critical_path():
    pid = new_prd()
    client.post(f"/api/prds/{pid}/allocate")
    plan = client.get(f"/api/prds/{pid}/plan").json()
    assert plan["dependencies"]["ok"]
    assert plan["critical_path"]["points"] > 0
    sprint_of = {i["task_id"]: s["sprint"] for s in plan["schedule"]["sprints"] for i in s["tasks"]}
    assert sprint_of["BE-002"] >= sprint_of["BE-001"]  # prerequisite never later
    assert sprint_of["FE-002"] >= sprint_of["BE-002"]


def test_team_crud():
    r = client.post("/api/team", json={"name": "Zed", "role": "Backend", "capacity_points": 12})
    assert r.status_code == 201
    dev_id = r.json()["id"]
    assert client.put(f"/api/team/{dev_id}", json={"name": "Zed2", "role": "Backend", "capacity_points": 9}).json()["name"] == "Zed2"
    assert len(client.get("/api/team").json()) == 6
    assert client.delete(f"/api/team/{dev_id}").status_code == 200
    assert client.delete(f"/api/team/{dev_id}").status_code == 404


def test_deleting_developer_unassigns_their_tasks():
    pid = new_prd()
    client.post(f"/api/prds/{pid}/allocate")
    client.delete("/api/team/d5")  # the only DevOps developer
    view = client.get(f"/api/prds/{pid}").json()
    assert {"DO-001", "DO-002"} <= set(view["unassigned_task_ids"])


def test_data_persists_in_database_between_reads():
    pid = new_prd()
    client.post(f"/api/prds/{pid}/allocate")
    fresh = store.get_prd(pid)  # re-read from the database, not from memory
    assert len(fresh.tasks) == 8 and all(fresh.assignments.values())


def test_upload_text_and_pdf():
    r = client.post("/api/prds/upload", data={"title": "T"}, files={"file": ("a.txt", b"Users can log in.", "text/plain")})
    assert r.status_code == 201 and r.json()["chars"] == 17
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), "Build a login page")
    r = client.post("/api/prds/upload", data={"title": "P"}, files={"file": ("a.pdf", doc.tobytes(), "application/pdf")})
    assert r.status_code == 201
    assert "login" in store.get_prd(r.json()["id"]).content


def test_upload_rejects_bad_files():
    r = client.post("/api/prds/upload", data={"title": "T"}, files={"file": ("a.exe", b"zz", "application/octet-stream")})
    assert r.status_code == 400
    r = client.post("/api/prds/upload", data={"title": "T"}, files={"file": ("a.txt", b"   ", "text/plain")})
    assert r.status_code == 400


def test_portfolio_allocates_two_prds_together():
    a, b = new_prd("A"), new_prd("B")
    r = client.post("/api/portfolio/allocate", json={"prd_ids": [a, b]})
    assert r.status_code == 200
    body = r.json()
    assert body["n_tasks"] == 16 and body["unassigned"] == []
    # joint load is balanced within roles, and saved back to each PRD
    assert all(client.get(f"/api/prds/{i}").json()["unassigned_task_ids"] == [] for i in (a, b))


def test_approve_assigns_in_jira_and_links_dependencies():
    client.put("/api/team/d3", json={"name": "Chen", "role": "Backend", "capacity_points": 20, "jira_account_id": "acc-chen"})
    pid = new_prd()
    client.post(f"/api/prds/{pid}/allocate")
    view = client.post(f"/api/prds/{pid}/approve").json()
    assert any(j["assigned_in_jira"] for j in view["jira"])
    assert any(c["assignee_account_id"] == "acc-chen" for c in mock_jira.created)
    assert len(mock_jira.links) > 0  # BE-001 blocks BE-002, etc.


def test_sync_team_with_jira_sets_account_ids():
    out = client.post("/api/team/sync-jira").json()
    assert all(o["jira_account_id"] for o in out)
    assert all(d["jira_account_id"] for d in client.get("/api/team").json())
