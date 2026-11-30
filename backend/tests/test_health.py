"""Smoke test: the FastAPI app boots, config loads, /health responds."""
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_ok():
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["version"]
    assert body["lm_studio"].startswith("http")
    # Jira is unconfigured by default (no .env yet)
    assert "jira_configured" in body
