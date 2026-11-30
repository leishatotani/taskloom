"""Benchmark: random vs round-robin vs greedy vs CP-SAT on generated scenarios.

Run from the project root:
    .venv/bin/python backend/scripts/benchmark_allocators.py [n_scenarios]

For each scenario we measure (lower is better unless noted):
  spread      - busiest developer's points minus least busy developer's points
  max_load    - points of the busiest developer
  over_cap    - number of developers pushed past their capacity
  unassigned  - tasks that got no developer
Results are averaged over all scenarios and also written to results/allocator_benchmark.csv.
"""
import csv
import os
import random
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.allocation import greedy_allocate  # noqa: E402
from app.optimizer import optimal_allocate, random_allocate, round_robin_allocate  # noqa: E402
from app.schemas import Developer, DevType, Effort, Priority, Task  # noqa: E402

METHODS = {
    "random": lambda t, d, s: random_allocate(t, d, seed=s),
    "round_robin": lambda t, d, s: round_robin_allocate(t, d),
    "greedy_lpt": lambda t, d, s: greedy_allocate(t, d),
    "cp_sat": lambda t, d, s: optimal_allocate(t, d, time_limit_s=2.0),
}


def make_scenario(rng: random.Random):
    roles = list(DevType)
    devs = []
    for i in range(rng.randint(3, 8)):
        devs.append(Developer(id=f"d{i}", name=f"d{i}", role=rng.choice(roles),
                              capacity_points=rng.randint(12, 24)))
    tasks = [
        Task(id=f"t{i}", title=f"t{i}", type=rng.choice(roles),
             estimated_effort=rng.choice(list(Effort)), priority=rng.choice(list(Priority)))
        for i in range(rng.randint(8, 30))
    ]
    return tasks, devs


def measure(res, devs):
    pts = [l.assigned_points for l in res.loads]
    cap = {d.id: d.capacity_points for d in devs}
    return {
        "spread": max(pts) - min(pts),
        "max_load": max(pts),
        "over_cap": sum(1 for l in res.loads if l.assigned_points > cap[l.developer_id]),
        "unassigned": len(res.unassigned_task_ids),
    }


def main(n: int) -> None:
    rng = random.Random(42)
    rows = []
    for sc in range(n):
        tasks, devs = make_scenario(rng)
        for name, fn in METHODS.items():
            t0 = time.perf_counter()
            res = fn(tasks, devs, sc)
            m = measure(res, devs)
            m.update(scenario=sc, method=name, seconds=round(time.perf_counter() - t0, 4))
            rows.append(m)

    os.makedirs("results", exist_ok=True)
    with open("results/allocator_benchmark.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["scenario", "method", "spread", "max_load", "over_cap", "unassigned", "seconds"])
        w.writeheader()
        w.writerows(rows)

    print(f"{n} scenarios (seed 42). Mean per method:\n")
    print(f"{'method':<12}{'spread':>8}{'max_load':>10}{'over_cap':>10}{'unassigned':>12}{'sec':>8}")
    for name in METHODS:
        r = [x for x in rows if x["method"] == name]
        avg = lambda k: statistics.mean(x[k] for x in r)
        print(f"{name:<12}{avg('spread'):>8.2f}{avg('max_load'):>10.2f}{avg('over_cap'):>10.2f}"
              f"{avg('unassigned'):>12.2f}{avg('seconds'):>8.3f}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 200)
