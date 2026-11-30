"""Offline end-to-end demo of the pipeline (mock SLM + mock Jira — no LM Studio/Jira needed).

Run from anywhere:
    .\.venv\Scripts\python.exe backend\scripts\demo_pipeline.py
Prints: PRD -> extracted tasks -> greedy allocation -> per-dev load -> Jira issue keys.
"""
import os
import sys

# Make `app` importable no matter the current directory.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # -> backend/

from fastapi.testclient import TestClient  # noqa: E402

from app.jira_client import MockJira  # noqa: E402
from app.main import app, jira_dep, slm_dep  # noqa: E402
from app.slm import MockSLMClient  # noqa: E402

app.dependency_overrides[slm_dep] = lambda: MockSLMClient()
app.dependency_overrides[jira_dep] = lambda: MockJira(project_key="DEMO")
client = TestClient(app)


def main() -> None:
    prd = client.post(
        "/api/prds",
        json={"title": "User Authentication", "content": "Users can sign up, log in, and view a profile."},
    ).json()
    pid = prd["id"]

    ext = client.post(f"/api/prds/{pid}/extract").json()
    print(f"PRD '{prd['title']}' -> {len(ext['tasks'])} tasks:")
    for t in ext["tasks"]:
        print(f"  {t['id']:<7} [{t['type']:<8}] {t['priority']:<8} {t['estimated_effort']:<2} {t['title']}")

    al = client.post(f"/api/prds/{pid}/allocate").json()
    print("\nGreedy allocation (role-aware, load-balanced):")
    for a in al["assignments"]:
        print(f"  {a['task_id']:<7} -> {a['developer_name']}")

    print("\nPer-developer load:")
    for load in al["loads"]:
        print(f"  {load['name']:<6} ({load['role']:<8}) {load['assigned_points']:>2} pts / {load['task_count']} tasks")
    print(f"\nBalance stats: {al['stats']}")

    ap = client.post(f"/api/prds/{pid}/approve").json()
    print("\nApproved -> Jira issues:")
    for j in ap["jira"]:
        print(f"  {j['task_id']:<7} -> {j['key']}   (suggested assignee: {j['assignee']})")


if __name__ == "__main__":
    main()
