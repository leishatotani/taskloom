"""Tests for learning from Team Lead overrides."""
from fastapi.testclient import TestClient

from app.jira_client import MockJira
from app.learning import compute_affinity, similarity, tokens
from app.main import app, jira_dep, slm_dep
from app.optimizer import optimal_allocate
from app.schemas import Developer, DevType, Effort, Task
from app.slm import MockSLMClient
from app.store import store

client = TestClient(app)


def T(tid, title, effort=Effort.m):
    return Task(id=tid, title=title, type=DevType.backend, estimated_effort=effort)


def D(did):
    return Developer(id=did, name=did, role=DevType.backend)


def test_similarity_and_tokens():
    assert similarity(tokens("payment gateway integration"), tokens("integrate payment gateway")) > 0.3
    assert similarity(tokens("payment gateway"), tokens("email template")) == 0.0
    assert similarity(set(), {"a"}) == 0.0


def test_affinity_only_for_similar_tasks():
    aff = compute_affinity([T("a", "Payment gateway integration"), T("b", "Email templates")], [D("x")],
                           [{"text": "Integrate payment gateway", "developer_id": "x"}])
    assert ("a", "x") in aff and ("b", "x") not in aff


def test_affinity_breaks_ties_without_hurting_balance():
    tasks = [T("a", "Payment gateway integration"), T("b", "Email templates")]  # equal size
    devs = [D("x"), D("y")]
    aff = {("a", "y"): 10}  # the lead prefers y for the payment task
    res = optimal_allocate(tasks, devs, affinity=aff)
    by = {a.task_id: a.developer_id for a in res.assignments}
    assert by["a"] == "y" and by["b"] == "x"  # preference honoured, still perfectly balanced
    assert max(l.assigned_points for l in res.loads) == 3


def test_affinity_never_overrides_balance():
    tasks = [T("a", "Payment gateway", Effort.l), T("b", "Payment refunds", Effort.l)]
    devs = [D("x"), D("y")]
    aff = {("a", "y"): 50, ("b", "y"): 50}  # strongly prefers y for both, but that would overload y
    res = optimal_allocate(tasks, devs, affinity=aff)
    assert sorted(l.assigned_points for l in res.loads) == [5, 5]


def test_api_logs_override_and_reuses_it():
    store.reset()
    app.dependency_overrides[slm_dep] = lambda: MockSLMClient()
    app.dependency_overrides[jira_dep] = lambda: MockJira()
    try:
        pid = client.post("/api/prds", json={"title": "A", "content": "x"}).json()["id"]
        client.post(f"/api/prds/{pid}/extract")
        client.post(f"/api/prds/{pid}/allocate")
        assert client.get("/api/learning").json()["n_overrides"] == 0
        current = client.get(f"/api/prds/{pid}").json()["assignments"]
        holder = next(a["developer_id"] for a in current if a["task_id"] == "BE-002")
        other = "d3" if holder == "d4" else "d4"  # the other backend developer
        client.put(f"/api/prds/{pid}/assignments/BE-002", json={"developer_id": other})
        client.put(f"/api/prds/{pid}/assignments/BE-002", json={"developer_id": other})  # same again: not a new override
        summary = client.get("/api/learning").json()
        assert summary["n_overrides"] == 1 and list(summary["per_developer"].values()) == [1]
        assert client.delete("/api/learning").json()["cleared"] is True
        assert client.get("/api/learning").json()["n_overrides"] == 0
    finally:
        app.dependency_overrides.clear()
