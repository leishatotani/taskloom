"""Score PRD -> task extraction against the hand-written gold dataset.

Run from the project root (Ollama must be running for model names):
    .venv/bin/python backend/scripts/evaluate_extraction.py rules llama3.2:3b qwen2.5:3b llama3.1:latest

`rules` is the no-AI keyword baseline. Any other name is an Ollama model.

How a gold task counts as FOUND: some predicted task's title+description contains every
keyword of the gold entry (case-insensitive). It counts as TYPE-CORRECT if that matching
task also carries the gold type. PRECISION is the share of predicted tasks that match at
least one gold entry. This is a keyword-overlap proxy, not a human judgement - see the report.
"""
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from app.extraction import RuleBasedExtractor, sanitize_tasks  # noqa: E402
from app.schemas import TaskList  # noqa: E402
from app.slm import SLMClient  # noqa: E402

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434/v1")


def make_client(name: str):
    if name == "rules":
        return RuleBasedExtractor()
    from openai import OpenAI

    return SLMClient(client=OpenAI(base_url=OLLAMA_URL, api_key="ollama", timeout=240.0), model=name)


def text_of(t) -> str:
    return f"{t.title} {t.description}".lower()


def score_prd(tasks, gold):
    found = typed = 0
    for g in gold:
        matches = [t for t in tasks if all(k in text_of(t) for k in g["must"])]
        found += bool(matches)
        typed += any(t.type.value == g["type"] for t in matches)
    relevant = sum(any(all(k in text_of(t) for k in g["must"]) for g in gold) for t in tasks)
    return found, typed, relevant


def run_model(name: str, data: list[dict]) -> dict:
    client = make_client(name)
    calls = {"n": 0}  # model calls for the current PRD (reset each iteration)
    if name != "rules":
        original = client._complete

        def counting(messages):
            calls["n"] += 1
            return original(messages)

        client._complete = counting  # wrap ONCE, outside the loop
    rows = []
    for item in data:
        t0 = time.perf_counter()
        calls["n"] = 0
        status, repairs, tasks = "ok", 0, []
        try:
            if name == "rules":
                tasks = client.extract_tasks(item["prd"]).tasks
            else:
                raw: TaskList = client._extract_chunk(item["prd"], max_retries=2)
                tasks, notes = sanitize_tasks(raw.tasks)
                repairs = len(notes)
        except Exception as e:  # model unreachable or invalid after retries
            status = f"fail: {str(e)[:80]}"
        found, typed, relevant = score_prd(tasks, item["gold"])
        rows.append({
            "prd": item["id"], "status": status, "n_tasks": len(tasks), "gold": len(item["gold"]),
            "found": found, "type_correct": typed, "relevant": relevant, "repairs": repairs,
            "first_try_valid": status == "ok" and (name == "rules" or calls["n"] == 1),
            "seconds": round(time.perf_counter() - t0, 1),
        })
        print(f"  {name:<16}{item['id']:<14}{status[:20]:<22}tasks={len(tasks):<3}found={found}/{len(item['gold'])} "
              f"type_ok={typed} {rows[-1]['seconds']}s", flush=True)
    g = sum(r["gold"] for r in rows)
    n = sum(r["n_tasks"] for r in rows)
    return {
        "model": name,
        "success_rate": round(sum(r["status"] == "ok" for r in rows) / len(rows), 3),
        "first_try_valid_rate": round(sum(r["first_try_valid"] for r in rows) / len(rows), 3),
        "recall": round(sum(r["found"] for r in rows) / g, 3),
        "type_accuracy": round(sum(r["type_correct"] for r in rows) / max(1, sum(r["found"] for r in rows)), 3),
        "precision": round(sum(r["relevant"] for r in rows) / max(1, n), 3),
        "avg_tasks": round(n / len(rows), 1),
        "repairs_per_prd": round(sum(r["repairs"] for r in rows) / len(rows), 2),
        "avg_seconds": round(sum(r["seconds"] for r in rows) / len(rows), 1),
        "rows": rows,
    }


def main(models: list[str]) -> None:
    data = json.load(open(os.path.join(ROOT, "eval", "prd_dataset.json")))
    results = [run_model(m, data) for m in models]
    os.makedirs("results", exist_ok=True)
    out = "results/extraction_eval.json"
    json.dump(results, open(out, "w"), indent=1)
    print(f"\n{len(data)} PRDs, {sum(len(d['gold']) for d in data)} gold tasks\n")
    hdr = f"{'model':<18}{'success':>8}{'1st-try':>9}{'recall':>8}{'type acc':>9}{'precis.':>8}{'tasks':>7}{'repairs':>8}{'sec':>7}"
    print(hdr)
    for r in results:
        print(f"{r['model']:<18}{r['success_rate']:>8.2f}{r['first_try_valid_rate']:>9.2f}{r['recall']:>8.2f}"
              f"{r['type_accuracy']:>9.2f}{r['precision']:>8.2f}{r['avg_tasks']:>7}{r['repairs_per_prd']:>8}{r['avg_seconds']:>7}")
    print(f"\nsaved {out}")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rules"])
