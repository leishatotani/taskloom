"""Tests for the CP-SAT optimizer and the naive baselines."""
from app.allocation import greedy_allocate
from app.optimizer import optimal_allocate, random_allocate, round_robin_allocate
from app.schemas import Developer, DevType, Effort, Priority, Task


def mk_task(tid, ttype, effort=Effort.m, priority=Priority.medium):
    return Task(id=tid, title=tid, type=ttype, estimated_effort=effort, priority=priority)


def mk_dev(did, role, cap=20):
    return Developer(id=did, name=did, role=role, capacity_points=cap)


def test_optimal_respects_roles():
    tasks = [mk_task("f", DevType.frontend), mk_task("b", DevType.backend)]
    devs = [mk_dev("F", DevType.frontend), mk_dev("B", DevType.backend)]
    res = optimal_allocate(tasks, devs)
    assert {a.task_id: a.developer_id for a in res.assignments} == {"f": "F", "b": "B"}


def test_optimal_beats_greedy_on_classic_case():
    # Sizes 5,5,3,3,3,... greedy (LPT) is suboptimal here; optimum splits 8/8... use 3,3,2,2,2 -> 6/6.
    sizes = [Effort.m, Effort.m, Effort.s, Effort.s, Effort.s]  # 3,3,2,2,2 = 12 -> best max load 6
    tasks = [mk_task(f"t{i}", DevType.backend, e) for i, e in enumerate(sizes)]
    devs = [mk_dev("B1", DevType.backend), mk_dev("B2", DevType.backend)]
    opt = max(l.assigned_points for l in optimal_allocate(tasks, devs).loads)
    gr = max(l.assigned_points for l in greedy_allocate(tasks, devs).loads)
    assert opt == 6
    assert opt <= gr


def test_optimal_never_exceeds_capacity():
    tasks = [mk_task(f"t{i}", DevType.backend, Effort.l) for i in range(6)]  # 6 x 5 = 30 points
    devs = [mk_dev("B1", DevType.backend, cap=10), mk_dev("B2", DevType.backend, cap=10)]
    res = optimal_allocate(tasks, devs)
    assert all(l.assigned_points <= 10 for l in res.loads)
    assert len(res.unassigned_task_ids) == 2  # only 4 tasks fit


def test_optimal_prefers_high_priority_when_capacity_short():
    tasks = [mk_task("low", DevType.backend, Effort.l, Priority.low),
             mk_task("crit", DevType.backend, Effort.l, Priority.critical)]
    res = optimal_allocate(tasks, [mk_dev("B", DevType.backend, cap=5)])
    assert res.unassigned_task_ids == ["low"]


def test_no_developer_for_role_leaves_unassigned():
    res = optimal_allocate([mk_task("d", DevType.devops)], [mk_dev("F", DevType.frontend)])
    assert res.unassigned_task_ids == ["d"]


def test_round_robin_and_random_cover_all_tasks():
    tasks = [mk_task(f"t{i}", DevType.frontend) for i in range(5)]
    devs = [mk_dev("F1", DevType.frontend), mk_dev("F2", DevType.frontend)]
    for res in (round_robin_allocate(tasks, devs), random_allocate(tasks, devs, seed=1)):
        assert res.unassigned_task_ids == []
        assert sum(l.task_count for l in res.loads) == 5


def test_random_is_reproducible_with_seed():
    tasks = [mk_task(f"t{i}", DevType.frontend) for i in range(8)]
    devs = [mk_dev("F1", DevType.frontend), mk_dev("F2", DevType.frontend)]
    a = [x.developer_id for x in random_allocate(tasks, devs, seed=7).assignments]
    b = [x.developer_id for x in random_allocate(tasks, devs, seed=7).assignments]
    assert a == b
