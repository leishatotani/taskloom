"""Tests for learning from Team Lead overrides."""
from app.learning import compute_affinity, similarity, tokens
from app.optimizer import optimal_allocate
from app.schemas import Developer, DevType, Effort, Task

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
