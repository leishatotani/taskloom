"""Tests for dependency validation, critical path and sprint scheduling."""
import pytest

from app.planning import critical_path, schedule_sprints, topological_order, validate_dependencies
from app.schemas import Developer, DevType, Effort, Task


def T(tid, deps=(), effort=Effort.m, ttype=DevType.backend):
    return Task(id=tid, title=tid, type=ttype, estimated_effort=effort, dependencies=list(deps))


def D(did, cap=20, role=DevType.backend):
    return Developer(id=did, name=did, role=role, capacity_points=cap)


def test_valid_graph():
    assert validate_dependencies([T("a"), T("b", ["a"])])["ok"]


def test_detects_unknown_self_and_cycle():
    r = validate_dependencies([T("a", ["zzz"]), T("b", ["b"]), T("c", ["d"]), T("d", ["c"])])
    assert r["unknown"] == [{"task_id": "a", "missing": "zzz"}]
    assert r["self_dependencies"] == ["b"]
    assert r["cycles"] and not r["ok"]


def test_topological_order_puts_prereqs_first():
    order = topological_order([T("c", ["b"]), T("b", ["a"]), T("a")])
    assert order.index("a") < order.index("b") < order.index("c")


def test_topological_order_raises_on_cycle():
    with pytest.raises(ValueError):
        topological_order([T("a", ["b"]), T("b", ["a"])])


def test_critical_path_longest_chain():
    # a(3) -> b(3) -> d(3) = 9 ; a -> c(5) -> d = 3+5+3 = 11
    tasks = [T("a"), T("b", ["a"]), T("c", ["a"], Effort.l), T("d", ["b", "c"])]
    cp = critical_path(tasks)
    assert cp["path"] == ["a", "c", "d"] and cp["points"] == 11


def test_sprints_respect_dependencies_and_capacity():
    tasks = [T("a", effort=Effort.l), T("b", ["a"], Effort.l), T("c", effort=Effort.l)]  # 5 pts each
    devs = [D("B1", cap=8)]
    assign = {"a": "B1", "b": "B1", "c": "B1"}
    res = schedule_sprints(tasks, devs, assign)
    sprint_of = {i["task_id"]: s["sprint"] for s in res["sprints"] for i in s["tasks"]}
    assert sprint_of["b"] >= sprint_of["a"]
    for s in res["sprints"]:
        pts = sum(i["points"] for i in s["tasks"])
        assert pts <= 8 or len(s["tasks"]) == 1
    assert res["n_sprints"] == 3  # 5 pts each, cap 8 -> one per sprint


def test_unassigned_tasks_are_reported_not_scheduled():
    res = schedule_sprints([T("a"), T("b", ["a"])], [D("B1")], {"a": "B1", "b": None})
    assert res["unscheduled"] == ["b"]
    assert res["n_sprints"] == 1
