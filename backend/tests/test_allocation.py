"""Tests for the greedy allocation engine (no LM Studio / Jira needed)."""
from app.allocation import greedy_allocate, load_balance_stats
from app.schemas import Developer, DevType, Effort, Priority, Task


def mk_task(tid: str, ttype: DevType, effort: Effort = Effort.m, priority: Priority = Priority.medium) -> Task:
    return Task(id=tid, title=tid, type=ttype, estimated_effort=effort, priority=priority)


def mk_dev(did: str, role: DevType, name: str | None = None) -> Developer:
    return Developer(id=did, name=name or did, role=role)


def test_role_matching():
    tasks = [mk_task("fe1", DevType.frontend), mk_task("be1", DevType.backend), mk_task("do1", DevType.devops)]
    devs = [mk_dev("F", DevType.frontend), mk_dev("B", DevType.backend), mk_dev("D", DevType.devops)]
    res = greedy_allocate(tasks, devs)
    by_task = {a.task_id: a.developer_id for a in res.assignments}
    assert by_task == {"fe1": "F", "be1": "B", "do1": "D"}
    assert res.unassigned_task_ids == []


def test_load_balanced_across_same_role():
    tasks = [mk_task(f"fe{i}", DevType.frontend, effort=Effort.m) for i in range(4)]
    devs = [mk_dev("F1", DevType.frontend), mk_dev("F2", DevType.frontend)]
    res = greedy_allocate(tasks, devs)
    counts = {load.developer_id: load.task_count for load in res.loads}
    pts = {load.developer_id: load.assigned_points for load in res.loads}
    assert counts == {"F1": 2, "F2": 2}
    assert pts["F1"] == pts["F2"]


def test_unassigned_when_no_dev_for_role():
    res = greedy_allocate([mk_task("do1", DevType.devops)], [mk_dev("F1", DevType.frontend)])
    assert res.unassigned_task_ids == ["do1"]
    assert res.assignments[0].developer_id is None


def test_effort_weighted_balance():
    # One XL (8) + two S (2) backend tasks over 2 devs: LPT -> {XL}=8 vs {S,S}=4.
    tasks = [
        mk_task("xl", DevType.backend, effort=Effort.xl),
        mk_task("s1", DevType.backend, effort=Effort.s),
        mk_task("s2", DevType.backend, effort=Effort.s),
    ]
    devs = [mk_dev("B1", DevType.backend), mk_dev("B2", DevType.backend)]
    res = greedy_allocate(tasks, devs)
    assert sorted(load.assigned_points for load in res.loads) == [4, 8]


def test_all_tasks_accounted_for_and_order_preserved():
    tasks = [mk_task(c, DevType.frontend) for c in "abcde"]
    devs = [mk_dev("F1", DevType.frontend), mk_dev("F2", DevType.frontend)]
    res = greedy_allocate(tasks, devs)
    assert [a.task_id for a in res.assignments] == list("abcde")
    assert {a.task_id for a in res.assignments} == {t.id for t in tasks}


def test_balance_stats_perfectly_balanced():
    tasks = [mk_task(f"t{i}", DevType.frontend, effort=Effort.m) for i in range(4)]
    devs = [mk_dev("F1", DevType.frontend), mk_dev("F2", DevType.frontend)]
    stats = load_balance_stats(greedy_allocate(tasks, devs))
    assert stats["n_devs"] == 2
    assert stats["spread"] == 0
    assert stats["stdev"] == 0.0
