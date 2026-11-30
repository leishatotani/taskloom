"""Tests for the SLM extractor using a fake model (no LM Studio needed)."""
import pytest

from app.schemas import DevType, TaskList
from app.slm import SLMClient, build_task_schema

GOOD_JSON = (
    '{"tasks":[{"id":"BE-001","title":"Auth endpoint","description":"Login API",'
    '"type":"Backend","priority":"High","estimated_effort":"M","dependencies":[],'
    '"acceptance_criteria":["returns 200 on valid creds"]}]}'
)
# Invalid `type` enum -> Pydantic ValidationError, triggering a repair retry.
BAD_JSON = '{"tasks":[{"id":"X","title":"bad","type":"NotARole"}]}'


class FakeSLM(SLMClient):
    """SLMClient whose model call returns canned strings, in sequence."""

    def __init__(self, responses):
        self._client = object()  # bypass OpenAI construction
        self.model = "fake"
        self._responses = list(responses)
        self.calls = 0

    def _complete(self, messages):
        out = self._responses[self.calls]
        self.calls += 1
        return out


def test_extract_good_json():
    client = FakeSLM([GOOD_JSON])
    tl = client.extract_tasks("some prd")
    assert isinstance(tl, TaskList)
    assert len(tl.tasks) == 1
    assert tl.tasks[0].type == DevType.backend
    assert client.calls == 1


def test_extract_retries_then_succeeds():
    client = FakeSLM([BAD_JSON, GOOD_JSON])
    tl = client.extract_tasks("prd", max_retries=2)
    assert len(tl.tasks) == 1
    assert client.calls == 2  # first bad, second good


def test_extract_gives_up_after_retries():
    client = FakeSLM([BAD_JSON, BAD_JSON, BAD_JSON])
    with pytest.raises(ValueError):
        client.extract_tasks("prd", max_retries=2)
    assert client.calls == 3


def test_schema_shape():
    schema = build_task_schema()
    assert schema["type"] == "json_schema"
    assert schema["json_schema"]["strict"] is True
    items = schema["json_schema"]["schema"]["properties"]["tasks"]["items"]
    assert items["properties"]["type"]["enum"] == ["Frontend", "Backend", "DevOps"]
