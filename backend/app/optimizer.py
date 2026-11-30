"""Allocation methods to compare: CP-SAT optimizer plus two naive baselines.

All three return the same `AllocationResult` as `greedy_allocate`, so they can be
swapped in anywhere and compared fairly.

Plain-English idea of the optimizer:
  Every (task, developer) pair gets a yes/no switch. Rules ("constraints"):
    1. each task goes to at most one developer, and only one with the right role
    2. a developer's total points must not exceed their capacity
  Goal ("objective"): first assign as much work as possible (weighted by
  priority), then make the busiest developer's load as small as possible.
  The solver searches for the best switch settings.
"""
from __future__ import annotations

import random
from collections import defaultdict

from ortools.sat.python import cp_model

from app.schemas import Assignment, AllocationResult, DevLoad, Developer, Task


def _build_result(
    tasks: list[Task], developers: list[Developer], chosen: dict[str, str | None], why: str
) -> AllocationResult:
    points = {d.id: 0 for d in developers}
    counts = {d.id: 0 for d in developers}
    task_by_id = {t.id: t for t in tasks}
    for tid, did in chosen.items():
        if did is not None:
            points[did] += task_by_id[tid].points
            counts[did] += 1
    assignments = [
        Assignment(task_id=t.id, developer_id=chosen.get(t.id), reason=why if chosen.get(t.id) else "unassigned")
        for t in tasks
    ]
    loads = [
        DevLoad(developer_id=d.id, name=d.name, role=d.role,
                assigned_points=points[d.id], task_count=counts[d.id])
        for d in developers
    ]
    unassigned = [t.id for t in tasks if chosen.get(t.id) is None]
    return AllocationResult(assignments=assignments, loads=loads, unassigned_task_ids=unassigned)


def random_allocate(tasks: list[Task], developers: list[Developer], seed: int = 0) -> AllocationResult:
    """Baseline 1: give each task to a random developer with the right role."""
    rng = random.Random(seed)
    by_role: dict = defaultdict(list)
    for d in developers:
        by_role[d.role].append(d)
    chosen = {t.id: (rng.choice(by_role[t.type]).id if by_role.get(t.type) else None) for t in tasks}
    return _build_result(tasks, developers, chosen, "random eligible developer")


def round_robin_allocate(tasks: list[Task], developers: list[Developer]) -> AllocationResult:
    """Baseline 2: hand tasks out in turn within each role, ignoring task size."""
    by_role: dict = defaultdict(list)
    for d in developers:
        by_role[d.role].append(d)
    turn: dict = defaultdict(int)
    chosen: dict[str, str | None] = {}
    for t in tasks:
        pool = by_role.get(t.type)
        if not pool:
            chosen[t.id] = None
            continue
        chosen[t.id] = pool[turn[t.type] % len(pool)].id
        turn[t.type] += 1
    return _build_result(tasks, developers, chosen, "round-robin")


def optimal_allocate(
    tasks: list[Task],
    developers: list[Developer],
    time_limit_s: float = 5.0,
    affinity: dict[tuple[str, str], int] | None = None,
    base_load: dict[str, int] | None = None,
) -> AllocationResult:
    """CP-SAT optimizer: respects role and capacity, minimizes the heaviest load.

    `base_load` is work people already carry (e.g. manual assignments kept as they are); it counts
    against capacity and balance. `affinity` (task_id, developer_id) -> bonus is a third, lowest-priority goal: it only
    decides between plans that are equally good on assigned work and on balance.
    """
    model = cp_model.CpModel()
    x: dict[tuple[str, str], cp_model.IntVar] = {}
    for t in tasks:
        for d in developers:
            if d.role == t.type:
                x[(t.id, d.id)] = model.NewBoolVar(f"x_{t.id}_{d.id}")

    # Rule 1: each task goes to at most one developer.
    for t in tasks:
        vars_t = [x[(t.id, d.id)] for d in developers if (t.id, d.id) in x]
        if vars_t:
            model.Add(sum(vars_t) <= 1)

    # Rule 2: never exceed a developer's capacity (counting work they already carry).
    base = base_load or {}
    load = {}
    has_terms = {}
    for d in developers:
        terms = [t.points * x[(t.id, d.id)] for t in tasks if (t.id, d.id) in x]
        has_terms[d.id] = bool(terms)
        load[d.id] = base.get(d.id, 0) + (sum(terms) if terms else 0)
        if terms:
            model.Add(load[d.id] <= d.capacity_points)

    # Objective, in two tiers (a large weight makes tier 1 always win):
    #   tier 1: assign as much priority-weighted work as possible
    #   tier 2: minimize the maximum developer load
    max_load = model.NewIntVar(0, (sum(t.points for t in tasks) or 1) + max(base.values(), default=0), "max_load")
    for d in developers:
        model.Add(max_load >= base.get(d.id, 0))
        if has_terms[d.id]:
            model.Add(load[d.id] <= max_load)
    affinity = affinity or {}
    aff_terms = [affinity[k] * x[k] for k in x if k in affinity]
    aff_total = sum(affinity[k] for k in x if k in affinity)
    w_balance = aff_total + 1                      # balance outranks any affinity
    big = ((sum(t.points for t in tasks) or 1) + 1) * w_balance  # assigned work outranks balance
    assigned_value = sum(
        t.priority_weight * t.points * x[(t.id, d.id)]
        for t in tasks for d in developers if (t.id, d.id) in x
    )
    model.Maximize(assigned_value * big - max_load * w_balance + (sum(aff_terms) if aff_terms else 0))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_s
    solver.parameters.num_workers = 4
    status = solver.Solve(model)

    chosen: dict[str, str | None] = {t.id: None for t in tasks}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for (tid, did), var in x.items():
            if solver.Value(var):
                chosen[tid] = did
    return _build_result(tasks, developers, chosen, "CP-SAT optimal")
