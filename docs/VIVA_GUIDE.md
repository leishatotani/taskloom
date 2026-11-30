# Viva guide — questions you should be able to answer

Answer each in your own words. If you cannot, open the file named in brackets and read the function.

## The project
1. **What problem does it solve?** Team Leads spend time turning PRDs into tasks and balancing work; manual splits are slow and uneven.
2. **What is a PRD / Jira / SLM?** PRD = document describing a feature. Jira = task-board tool. SLM = small language model that runs locally.
3. **Why local?** Confidential PRDs never leave the machine. [`slm.py`]
4. **Why human-in-the-loop?** AI makes mistakes; nothing goes to Jira until the lead approves. [`main.py: approve`]

## AI part
5. **How do you make a small model return valid output?** JSON-schema constrained output → Pydantic validation → up to 2 repair retries → sanitizer. [`slm.py`, `extraction.py`]
6. **What does the sanitizer fix?** duplicate ids, unknown/self dependencies, dependency loops, missing acceptance criteria.
7. **What if the PRD is long?** It is chunked by paragraph, each chunk extracted, results merged and de-duplicated. [`split_prd`, `merge_task_lists`]
8. **How did you choose the model?** Compared 3B–12B models plus a no-AI baseline on 12 hand-labelled PRDs. [`docs/EVALUATION.md`]

## Allocation
9. **Explain greedy.** Sort tasks (priority, size); give each to the least-loaded developer with the right role. [`allocation.py`]
10. **Explain the optimizer.** Yes/no variable per (task, developer); hard rules: role, one owner, capacity; goals: most work assigned → smallest max load → learned preferences. [`optimizer.py`]
11. **Why is it better?** Benchmark on 200 random scenarios: spread 11.5 vs 16.1 (greedy), no capacity violations. [`results/allocator_benchmark.csv`]
12. **Why does it leave more tasks unassigned?** It refuses to overload people; baselines overload them silently.
13. **What is "spread"?** Busiest person's points minus the least busy person's points.
14. **What is a critical path?** Longest chain of dependent tasks; it sets the minimum project length regardless of team size. [`planning.py`]

## Learning from overrides
15. **What does it learn?** Which developer the lead moves similar tasks to. Similarity = word overlap (Jaccard). [`learning.py`]
16. **Can learning make the plan unfair?** No — preference is only the third goal, a tie-breaker. Simulation: agreement ~33% → ~68%, balance unchanged. [`scripts/benchmark_learning.py`]
17. **Why does it stop at ~68%?** Balance outranks preference by design.

## Engineering
18. **What do the tests cover?** 60+ tests, ~93% line coverage: allocation, planning, extraction, API, Jira request shape, DB persistence. CI runs them on every push. [`backend/tests`, `.github/workflows/ci.yml`]
19. **How does Jira integration work?** REST v3 `POST /issue` with Basic auth (email + API token), description in ADF, assignee by `accountId`, `issueLink` of type "Blocks". [`jira_client.py`]
20. **How is data stored?** SQLAlchemy; SQLite by default, PostgreSQL via `DATABASE_URL` (Docker compose). [`store.py`]

## Be ready to admit
- Effort/priority from the model are guesses.
- The extraction metric is a proxy; precision/recall use keyword overlap.
- The benchmark scenarios are generated, not real teams.
- Any pilot/impact claim must be backed by the real data you collected (see `docs/IMPACT_AND_SDG.md`).
