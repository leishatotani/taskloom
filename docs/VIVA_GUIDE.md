# Viva guide: questions you should be able to answer

Answer in your own words. If you can't, open the file named in brackets and read that function.

## The idea
1. **What problem does it solve?** Leads spend time turning requirements into tasks and sharing them fairly; manual splits are slow, uneven and sometimes go to the wrong person.
2. **What is a PRD / Jira / SLM?** A PRD describes a feature; Jira is a task-board tool; an SLM is a small language model that runs on your own computer.
3. **Why local AI?** Confidential requirements never leave your machine. [`slm.py`, Settings → AI model]
4. **Why a human in the loop?** AI makes mistakes; nothing goes to Jira until a lead sends it, and every assignment can be changed. [`logic.py: sync_prd`]
5. **Who is it for, and why would they pay?** Team leads in companies with confidential requirements who use Jira; it removes the tedious breakdown and balancing step.

## Product structure (the midterm feedback: "too simple")
6. **What changed since midterm?** Companies (workspaces) with logins and roles; per-project teams; configurable roles; projects with several documents; a drag-and-drop board; sprint plan; safe repeatable Jira sync; PostgreSQL; an optimizer; learning from corrections; evaluation and tests. [`docs/ARCHITECTURE.md`]
7. **Who can do what?** Admin, Lead, Member, Viewer, plus a platform admin; enforced on the server. [`docs/ACCESS_AND_ROLES.md`, `deps.py`]
8. **How are companies kept apart?** Every record carries a workspace id and every query filters by it; a test tries to cross the boundary. [`store.py`, `test_auth_access.py`]
9. **How are secrets protected?** Passwords: salted scrypt hash. Jira token: encrypted at rest, never returned. [`security.py`]
10. **Why can I pick only some people for a project?** Real teams are subsets of the company; each person also has a share of their time per project. [`logic.py: project_devs`]
11. **Why can a person get no tasks?** They have no matching tasks (role or skills), or they are not on the project. The board says "Available. No matching tasks yet."

## AI part
12. **How do you get valid output from a small model?** Constrained JSON → validation → repair retries → sanitizer → role mapping. [`slm.py`, `extraction.py`]
13. **What does the sanitizer fix?** Duplicate ids, unknown or self dependencies, dependency loops, missing acceptance criteria.
14. **Which model and why?** Compared four local models and a no-AI baseline on 12 labelled PRDs; qwen2.5:3b had the best type accuracy and precision at 13 s per PRD. [`docs/EVALUATION.md`]

## Allocation and planning
15. **Explain the optimizer.** Yes/no switch per (task, person); hard rules: role, one owner, capacity; goals in order: most important work assigned → smallest maximum load → learned preferences and skills. [`optimizer.py`]
16. **Evidence it works?** 200 random scenarios: spread 11.5 vs greedy 16.1, never over capacity. [`results/allocator_benchmark.csv`]
17. **What is the critical path?** The longest chain of dependent tasks; it sets the earliest finish whatever the team size. [`planning.py`]
18. **What does learning do and not do?** Remembers where the lead moves similar tasks; only breaks ties so fairness is never reduced. Simulation: agreement ~33% → ~68%. [`learning.py`, `benchmark_learning.py`]

## Jira
19. **How does the integration work?** REST v3: Basic auth (email + API token), description in ADF, assignee by accountId, "Blocks" links. [`jira_client.py`]
20. **What if I press Send twice?** Only tasks without a ticket are created. [`logic.py: sync_prd`, a test and a live check]
21. **Bug story (shows rigour):** reading tickets back from the live Jira showed the dependency links were reversed; fixed and covered by a test.

## Engineering
22. **How is it tested?** 72 backend tests (~89% coverage) and an 87-check real-browser suite across every role. A CI workflow file exists locally but is not published to GitHub. [`backend/tests`, `e2e/`]
23. **How is it deployed?** `docker compose up --build`: PostgreSQL, backend, frontend. [`docker-compose.yml`]

## Be ready to admit
- Effort and priority come from a small model's guess.
- The extraction metric is a keyword proxy; models differ by less than the run-to-run noise (~0.06).
- Benchmarks use generated scenarios, not real teams; the learning simulation uses a perfectly consistent "lead".
- No pilot data yet (see `docs/IMPACT_AND_SDG.md`): impact is supported by benchmarks, not by user evidence.
- Login is basic (no single sign-on, no email delivery of invites, no rate limiting).
