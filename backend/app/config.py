"""Application settings, loaded from environment / backend/.env.

Uses pydantic-settings so secrets (Jira token, DB URL) never live in code.
Copy .env.example -> .env and fill in real values.
"""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Use the OS certificate store for HTTPS so calls to Jira Cloud succeed behind a
# corporate TLS-inspecting proxy (whose root CA isn't in certifi). No-op if absent.
try:
    import truststore

    truststore.inject_into_ssl()
except Exception:  # pragma: no cover
    pass

BASE_DIR = Path(__file__).resolve().parent.parent  # -> backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- App ---
    app_name: str = "Smart PRD-Based Task Planning & Allocation System"
    version: str = "0.1.0"

    # --- Database (PostgreSQL) ---
    # SQLite file by default (zero setup); set DATABASE_URL=postgresql+psycopg2://... for PostgreSQL.
    database_url: str = f"sqlite:///{BASE_DIR / 'data' / 'app.db'}"

    # --- LM Studio (local, OpenAI-compatible) ---
    lm_studio_base_url: str = "http://localhost:1234/v1"
    lm_studio_api_key: str = "lm-studio"  # placeholder; LM Studio ignores it
    lm_model_id: str = "qwen2.5:3b"  # best type accuracy/precision of the models compared (docs/EVALUATION.md)

    # --- Jira Cloud REST API v3 ---
    jira_base_url: str = ""              # https://<your-domain>.atlassian.net
    jira_email: str = ""
    jira_api_token: str = ""
    jira_project_key: str = "PROJ"

    # --- Demo / offline safety nets ---
    use_mock_slm: bool = False           # if true, extraction returns canned tasks (no LM Studio)
    # llm = local model via LM Studio/Ollama, rules = offline keyword extractor, mock = fixed demo tasks
    slm_mode: str = ""

    # --- Security ---
    app_secret: str = ""                 # signs login tokens and encrypts stored Jira tokens (auto-generated in dev)
    superadmin_email: str = ""           # platform super admin, created on first start
    superadmin_password: str = ""


settings = Settings()
