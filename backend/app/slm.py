"""PRD -> tasks extraction via a local SLM (LM Studio, OpenAI-compatible).

Reliability stack: grammar-constrained JSON (`response_format=json_schema`)
-> Pydantic validation -> bounded retry/repair. The model call is isolated in
`_complete()` so the extractor is unit-testable without a running LM Studio.
"""
from __future__ import annotations

from typing import Any, Optional

from pydantic import ValidationError

from app.config import settings
from app.extraction import RuleBasedExtractor, merge_task_lists, sanitize_tasks, split_prd
from app.schemas import TaskList

SYSTEM_PROMPT = """You are a senior tech lead. Convert the Product Requirements Document (PRD) \
into a complete list of concrete, independently-assignable engineering tasks.

Rules:
- Every task must be actionable within one sprint and grounded in the PRD (do not invent scope).
- Tag each task's `type` as exactly one of: {roles}.
- Split a requirement into multiple tasks when it spans layers (e.g. an API + its UI + its deploy).
- Fill `dependencies` with the ids of prerequisite tasks (use the ids you assign, e.g. "BE-001").
- Give a coarse `estimated_effort` t-shirt size (XS, S, M, L, XL) and a `priority` (Low, Medium, High, Critical).
- Every task needs at least one acceptance criterion.
- Return ONLY JSON matching the provided schema."""


DEFAULT_TASK_ROLES = ["Frontend", "Backend", "DevOps"]


def build_task_schema(roles: Optional[list[str]] = None) -> dict:
    """JSON schema for the model's `response_format` (inline enums for local-backend robustness)."""
    task = {
        "type": "object",
        "properties": {
            "id": {"type": "string"},
            "title": {"type": "string"},
            "description": {"type": "string"},
            "type": {"type": "string", "enum": list(roles or DEFAULT_TASK_ROLES)},
            "priority": {"type": "string", "enum": ["Low", "Medium", "High", "Critical"]},
            "estimated_effort": {"type": "string", "enum": ["XS", "S", "M", "L", "XL"]},
            "dependencies": {"type": "array", "items": {"type": "string"}},
            "acceptance_criteria": {"type": "array", "items": {"type": "string"}},
            "source_requirement": {"type": "string"},
        },
        "required": [
            "id", "title", "description", "type", "priority",
            "estimated_effort", "dependencies", "acceptance_criteria",
        ],
    }
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "task_list",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {"tasks": {"type": "array", "items": task}},
                "required": ["tasks"],
            },
        },
    }


class SLMClient:
    """Wraps an OpenAI-compatible endpoint (Ollama / LM Studio) for PRD -> TaskList extraction."""

    roles: list[str] = DEFAULT_TASK_ROLES  # overridden per workspace

    def __init__(self, client: Optional[Any] = None, model: Optional[str] = None,
                 base_url: Optional[str] = None, roles: Optional[list[str]] = None):
        self.roles = list(roles or DEFAULT_TASK_ROLES)
        if client is not None:
            self._client = client
        else:
            # Imported lazily so tests / non-SLM code don't require the openai package at import time.
            from openai import OpenAI

            self._client = OpenAI(
                base_url=base_url or settings.lm_studio_base_url,
                api_key=settings.lm_studio_api_key,
                timeout=240.0,
            )
        self.model = model or settings.lm_model_id

    def _complete(self, messages: list[dict]) -> str:
        """Single model call returning the raw JSON string. Overridden in tests."""
        resp = self._client.chat.completions.create(
            model=self.model,
            messages=messages,
            temperature=0.2,
            response_format=build_task_schema(self.roles),
        )
        return resp.choices[0].message.content

    def _extract_chunk(self, prd_text: str, max_retries: int) -> TaskList:
        """Extract tasks from one chunk, validating against the schema and repairing on failure."""
        messages: list[dict] = [
            {"role": "system", "content": SYSTEM_PROMPT.replace("{roles}", ", ".join(self.roles))},
            {"role": "user", "content": prd_text},
        ]
        last_err: Optional[Exception] = None
        for _attempt in range(max_retries + 1):
            raw = self._complete(messages)
            try:
                parsed = TaskList.model_validate_json(raw)
                bad = sorted({t.type for t in parsed.tasks if t.type not in self.roles})
                if bad:
                    raise ValueError(f"unknown role(s) {bad}; use only: {', '.join(self.roles)}")
                return parsed
            except (ValidationError, ValueError) as err:
                last_err = err
                messages += [
                    {"role": "assistant", "content": raw},
                    {"role": "user", "content": f"That failed validation: {err}. Return corrected JSON only."},
                ]
        raise ValueError(
            f"SLM failed to produce schema-valid output after {max_retries + 1} attempts: {last_err}"
        )

    def extract_tasks(self, prd_text: str, max_retries: int = 2) -> TaskList:
        """Chunk long PRDs, extract each chunk, merge, then repair small model mistakes."""
        chunks = split_prd(prd_text)
        if len(chunks) == 1:
            tasks, _ = sanitize_tasks(self._extract_chunk(chunks[0], max_retries).tasks)
            return TaskList(tasks=tasks)
        parts = [self._extract_chunk(c, max_retries).tasks for c in chunks]
        return TaskList(tasks=merge_task_lists(parts))


# A realistic canned extraction (user-auth feature) for offline demos / tests.
_SAMPLE_TASKS: dict = {
    "tasks": [
        {"id": "BE-001", "title": "Design user & session DB schema", "description": "Tables for users, credentials, sessions.",
         "type": "Backend", "priority": "High", "estimated_effort": "M", "dependencies": [],
         "acceptance_criteria": ["Schema migrates cleanly", "Unique constraint on email"], "source_requirement": "Accounts"},
        {"id": "BE-002", "title": "Implement signup & login API", "description": "REST endpoints for register/login.",
         "type": "Backend", "priority": "Critical", "estimated_effort": "L", "dependencies": ["BE-001"],
         "acceptance_criteria": ["POST /login returns 200 on valid creds", "409 on duplicate signup"], "source_requirement": "Auth"},
        {"id": "BE-003", "title": "Password hashing & JWT issuance", "description": "bcrypt + signed JWT sessions.",
         "type": "Backend", "priority": "High", "estimated_effort": "M", "dependencies": ["BE-002"],
         "acceptance_criteria": ["Passwords stored hashed", "JWT verified on protected routes"], "source_requirement": "Security"},
        {"id": "FE-001", "title": "Build login & signup forms", "description": "Accessible React forms.",
         "type": "Frontend", "priority": "High", "estimated_effort": "M", "dependencies": [],
         "acceptance_criteria": ["Forms render", "Inline field validation"], "source_requirement": "Auth UI"},
        {"id": "FE-002", "title": "Wire forms to auth API", "description": "Call endpoints, handle errors/tokens.",
         "type": "Frontend", "priority": "High", "estimated_effort": "M", "dependencies": ["FE-001", "BE-002"],
         "acceptance_criteria": ["Successful login stores token", "Errors surfaced to user"], "source_requirement": "Auth UI"},
        {"id": "FE-003", "title": "Profile page UI", "description": "View/edit basic profile.",
         "type": "Frontend", "priority": "Medium", "estimated_effort": "S", "dependencies": ["FE-002"],
         "acceptance_criteria": ["Profile loads for logged-in user"], "source_requirement": "Profile"},
        {"id": "DO-001", "title": "CI pipeline for build & test", "description": "GitHub Actions run tests on PR.",
         "type": "DevOps", "priority": "Medium", "estimated_effort": "S", "dependencies": [],
         "acceptance_criteria": ["CI runs pytest on every PR"], "source_requirement": "Delivery"},
        {"id": "DO-002", "title": "Deploy auth service + secrets", "description": "Containerize and deploy with secret management.",
         "type": "DevOps", "priority": "High", "estimated_effort": "M", "dependencies": ["BE-002"],
         "acceptance_criteria": ["Service reachable", "Secrets not in source"], "source_requirement": "Delivery"},
    ]
}


class MockSLMClient(SLMClient):
    """Offline stand-in returning a fixed, realistic task list (no LM Studio needed)."""

    def __init__(self):
        self._client = object()
        self.model = "mock-slm"
        self.roles = list(DEFAULT_TASK_ROLES)

    def extract_tasks(self, prd_text: str, max_retries: int = 2) -> TaskList:
        return TaskList.model_validate(_SAMPLE_TASKS)


def get_slm_client(ai: Optional[dict] = None, roles: Optional[list[str]] = None):
    """Pick the extractor from a workspace's AI settings: mode = llm | rules | mock.

    Without settings it falls back to the SLM_MODE / USE_MOCK_SLM environment variables."""
    if ai is None:
        mode = settings.slm_mode or ("mock" if settings.use_mock_slm else "llm")
        ai = {"mode": mode}
    mode = ai.get("mode", "rules")
    if mode == "mock":
        return MockSLMClient()
    if mode == "rules":
        return RuleBasedExtractor()
    return SLMClient(model=ai.get("model") or None, base_url=ai.get("base_url") or None, roles=roles)
