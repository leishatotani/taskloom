"""Simulate a Team Lead with hidden preferences and measure how fast the system learns them.

Run from the project root:   .venv/bin/python backend/scripts/benchmark_learning.py

Setup: 3 backend developers. A task theme (payments, email, search, ...) has a preferred
developer that only the simulated lead knows. Each round = a new PRD of 9 tasks. The system
suggests an allocation (using everything learned so far); the lead then fixes every
suggestion that disagrees with their preference, and those fixes become new training data.

Reported per round (mean over 100 simulated leads):
  agreement - share of suggestions that already matched the lead's preference
  max_load  - heaviest developer load (to confirm balance does not get worse)
"""
import os
import random
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.learning import compute_affinity, task_text  # noqa: E402
from app.optimizer import optimal_allocate  # noqa: E402
from app.schemas import Developer, DevType, Effort, Task  # noqa: E402

THEMES = {
    "payments": ["Integrate payment gateway", "Handle payment refunds", "Store payment receipts"],
    "email": ["Send email notifications", "Design email templates", "Handle email bounces"],
    "search": ["Build search index", "Implement search ranking", "Add search suggestions"],
    "reports": ["Generate monthly reports", "Export reports as CSV", "Schedule report delivery"],
    "auth": ["Implement login tokens", "Add token refresh", "Support login via SSO"],
}
DEVS = [Developer(id=f"d{i}", name=f"d{i}", role=DevType.backend, capacity_points=40) for i in range(3)]
ROUNDS, SIMS, TASKS_PER_ROUND = 8, 100, 9


def simulate(seed: int, learn: bool):
    rng = random.Random(seed)
    pref = {theme: rng.choice(DEVS).id for theme in THEMES}
    overrides: list[dict] = []
    agree, loads = [], []
    for r in range(ROUNDS):
        tasks, theme_of = [], {}
        for i in range(TASKS_PER_ROUND):
            theme = rng.choice(list(THEMES))
            t = Task(id=f"r{r}t{i}", title=rng.choice(THEMES[theme]), type=DevType.backend,
                     estimated_effort=rng.choice([Effort.s, Effort.m]))
            tasks.append(t)
            theme_of[t.id] = theme
        aff = compute_affinity(tasks, DEVS, overrides) if learn else None
        res = optimal_allocate(tasks, DEVS, time_limit_s=1.0, affinity=aff)
        got = {a.task_id: a.developer_id for a in res.assignments}
        agree.append(sum(got[t.id] == pref[theme_of[t.id]] for t in tasks) / len(tasks))
        loads.append(max(l.assigned_points for l in res.loads))
        for t in tasks:  # the lead corrects every disagreement
            if got[t.id] != pref[theme_of[t.id]]:
                overrides.append({"text": task_text(t), "developer_id": pref[theme_of[t.id]]})
    return agree, loads


def main():
    out = {}
    for learn in (False, True):
        runs = [simulate(s, learn) for s in range(SIMS)]
        out[learn] = (
            [statistics.mean(r[0][i] for r in runs) for i in range(ROUNDS)],
            [statistics.mean(r[1][i] for r in runs) for i in range(ROUNDS)],
        )
    print(f"{SIMS} simulated leads, {TASKS_PER_ROUND} tasks/round, 3 developers\n")
    print(f"{'round':<7}{'agree (no learning)':>21}{'agree (learning)':>18}{'max_load no/learn':>20}")
    for i in range(ROUNDS):
        print(f"{i + 1:<7}{out[False][0][i]:>21.2f}{out[True][0][i]:>18.2f}"
              f"{out[False][1][i]:>12.1f} /{out[True][1][i]:>5.1f}")
    os.makedirs("results", exist_ok=True)
    with open("results/learning_benchmark.csv", "w") as f:
        f.write("round,agree_no_learning,agree_learning,maxload_no_learning,maxload_learning\n")
        for i in range(ROUNDS):
            f.write(f"{i + 1},{out[False][0][i]:.3f},{out[True][0][i]:.3f},{out[False][1][i]:.2f},{out[True][1][i]:.2f}\n")


if __name__ == "__main__":
    main()
