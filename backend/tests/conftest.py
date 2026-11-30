"""Run all tests against a throwaway in-memory database, with helpers to sign people in."""
import os

os.environ["DATABASE_URL"] = "sqlite://"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.jira_client import MockJira  # noqa: E402
from app.main import app, jira_dep, slm_dep  # noqa: E402
from app.extraction import RuleBasedExtractor  # noqa: E402
from app.store import store  # noqa: E402

PRD_TEXT = ("Shoppers can add products to a cart. Checkout must accept card payments. "
            "The dashboard should display monthly sales as a chart. The service must be deployed with a CI pipeline.")


class Api:
    """A signed-in test client for one user."""

    def __init__(self, client: TestClient, token: str, workspace_id: int | None = None):
        self.c, self.token, self.ws = client, token, workspace_id

    @property
    def h(self) -> dict:
        h = {"Authorization": f"Bearer {self.token}"}
        if self.ws:
            h["X-Workspace"] = str(self.ws)
        return h

    def get(self, url, **kw):
        return self.c.get(url, headers=self.h, **kw)

    def post(self, url, json=None, **kw):
        return self.c.post(url, headers=self.h, json=json, **kw)

    def put(self, url, json=None, **kw):
        return self.c.put(url, headers=self.h, json=json, **kw)

    def delete(self, url, **kw):
        return self.c.delete(url, headers=self.h, **kw)


@pytest.fixture(autouse=True)
def _clean():
    store.reset()
    app.dependency_overrides[slm_dep] = lambda: RuleBasedExtractor()
    app.dependency_overrides[jira_dep] = lambda: JIRA
    global JIRA
    JIRA = MockJira(project_key="DEMO")
    yield
    app.dependency_overrides.clear()


JIRA = MockJira(project_key="DEMO")


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def jira():
    return JIRA


def signup(client, workspace="Acme", email="ann@acme.com", name="Ann") -> Api:
    r = client.post("/api/auth/signup", json={"workspace_name": workspace, "name": name, "email": email,
                                                "password": "password123"})
    assert r.status_code == 201, r.text
    return Api(client, r.json()["token"], r.json()["workspaces"][0]["workspace_id"])


@pytest.fixture
def admin(client) -> Api:
    return signup(client)


def invite_user(client, admin: Api, email: str, role: str, name: str = "Pat") -> Api:
    tok = admin.post("/api/access/invite", {"email": email, "role": role}).json()["token"]
    r = client.post("/api/auth/accept-invite", json={"token": tok, "name": name, "password": "password123"})
    assert r.status_code == 200, r.text
    return Api(client, r.json()["token"], admin.ws)


def make_people(admin: Api) -> list[int]:
    ids = []
    for n, role, skills in [("Aria", "Frontend", ["dashboard"]), ("Bala", "Frontend", []),
                            ("Chen", "Backend", ["payments"]), ("Devi", "Backend", []), ("Esa", "DevOps", [])]:
        ids.append(admin.post("/api/team", {"name": n, "role": role, "skills": skills, "capacity_days": 8}).json()["id"])
    return ids


def make_project(admin: Api, member_ids, name="Shop") -> int:
    return admin.post("/api/projects", {"name": name, "team": [{"member_id": i, "share": 100} for i in member_ids]}).json()["id"]


def add_prd(admin: Api, project_id: int, extract=True) -> int:
    pid = admin.post(f"/api/projects/{project_id}/prds", {"title": "Checkout", "content": PRD_TEXT}).json()["id"]
    if extract:
        assert admin.post(f"/api/prds/{pid}/extract").status_code == 200
    return pid
