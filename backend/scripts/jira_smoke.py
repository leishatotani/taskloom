"""Drive the full pipeline against REAL Jira (mock SLM), and print created issue keys.

Reads Jira creds from backend/.env. Run from anywhere:
    .\.venv\Scripts\python.exe backend\scripts\jira_smoke.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # -> backend/
os.environ.setdefault("USE_MOCK_SLM", "true")  # no LM Studio needed for the Jira test

from app.config import settings  # noqa: E402
from app.jira_client import RealJira, get_jira_adapter  # noqa: E402

jira = get_jira_adapter()
print(f"adapter = {type(jira).__name__} | project = {settings.jira_project_key} | base = {settings.jira_base_url}")
if not isinstance(jira, RealJira):
    print("ERROR: expected RealJira — backend/.env is not fully configured.")
    sys.exit(1)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app, slm_dep  # noqa: E402
from app.slm import MockSLMClient  # noqa: E402

app.dependency_overrides[slm_dep] = lambda: MockSLMClient()
client = TestClient(app)

pid = client.post(
    "/api/prds",
    json={
        "title": "User Authentication & Profiles",
        "content": "Users can sign up, log in, and view/edit a profile; ship with CI and secure secrets.",
    },
).json()["id"]
client.post(f"/api/prds/{pid}/extract")
client.post(f"/api/prds/{pid}/allocate")
view = client.post(f"/api/prds/{pid}/approve").json()

created = [j for j in view["jira"] if j["key"]]
print(f"\napprove -> created {len(created)}/{len(view['jira'])} issues in {settings.jira_project_key}:")
for j in view["jira"]:
    if j["key"]:
        print(f"  {j['task_id']:<7} -> {j['key']:<10} (suggested assignee: {j['assignee']})")
    else:
        print(f"  {j['task_id']:<7} -> ERROR: {(j['error'] or '')[:300]}")
