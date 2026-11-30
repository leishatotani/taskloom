"""Tests for sanitizing, chunking and the rule-based extractor."""
from app.extraction import RuleBasedExtractor, merge_task_lists, sanitize_tasks, split_prd
from app.planning import validate_dependencies
from app.schemas import DevType, Task


def T(tid, deps=(), title=None, ttype=DevType.backend, crit=("ok",)):
    return Task(id=tid, title=title or tid, type=ttype, dependencies=list(deps), acceptance_criteria=list(crit))


def test_sanitize_fixes_duplicates_unknowns_self_and_cycles():
    tasks = [T("a", ["a", "zzz"]), T("a"), T("b", ["c"]), T("c", ["b"])]
    cleaned, notes = sanitize_tasks(tasks)
    assert len({t.id for t in cleaned}) == 4
    assert validate_dependencies(cleaned)["ok"]
    assert len(notes) >= 4


def test_sanitize_adds_missing_acceptance_criteria():
    cleaned, _ = sanitize_tasks([T("a", crit=())])
    assert cleaned[0].acceptance_criteria


def test_split_prd_short_is_single_chunk():
    assert split_prd("hello world") == ["hello world"]


def test_split_prd_long_respects_limit_and_keeps_text():
    text = "\n\n".join(f"Paragraph {i}. " + "word " * 80 for i in range(30))
    chunks = split_prd(text, max_chars=1000)
    assert len(chunks) > 1 and all(len(c) <= 1100 for c in chunks)
    assert "Paragraph 29" in chunks[-1]


def test_merge_drops_duplicate_titles():
    merged = merge_task_lists([[T("a", title="Build login")], [T("a", title="build login!"), T("b", title="Other")]])
    assert len(merged) == 2


def test_rule_based_reacts_to_input_and_types_tasks():
    prd = ("Users must be able to reset their password by email. "
           "The dashboard should display monthly sales as a chart. "
           "The service must be deployed with a CI pipeline.")
    tasks = RuleBasedExtractor().extract_tasks(prd).tasks
    types = {t.type for t in tasks}
    assert types == {DevType.frontend, DevType.backend, DevType.devops}
    assert any("password" in t.title.lower() for t in tasks)
    assert validate_dependencies(tasks)["ok"]


def test_rule_based_ui_task_depends_on_api_task():
    tasks = RuleBasedExtractor().extract_tasks("The dashboard should display monthly sales as a chart.").tasks
    ui = next(t for t in tasks if t.type == DevType.frontend)
    assert ui.dependencies and ui.dependencies[0].startswith("BE-")


def test_rule_based_never_returns_empty():
    assert len(RuleBasedExtractor().extract_tasks("lorem ipsum dolor sit amet").tasks) == 1


def test_rule_based_titles_start_with_the_action():
    tasks = RuleBasedExtractor().extract_tasks(
        "Users must be able to reset their password by email. The service must be deployed with a CI pipeline.").tasks
    titles = [t.title for t in tasks]
    assert any(t.startswith("Reset their password") for t in titles)
    assert not any(t.lower().startswith(("be ", "the ")) for t in titles)
    assert any(t.startswith("Deployed") or "deployed" in t.lower() for t in titles)
