# Evaluation

Everything here is reproducible with the scripts named in each section. Raw outputs are in `results/`.

## 1. Task extraction: which model should we use?

**Setup.** 12 hand-written PRDs across different domains (accounts, e-commerce, chat, dashboards, booking, notifications, search, mobile onboarding, billing, files, HR, IoT) with **71 expected ("gold") tasks** (`backend/eval/prd_dataset.json`). Each model was asked to extract tasks from each PRD, using the same prompt, JSON-schema constrained output, temperature 0.2, and up to 2 repair retries (`backend/scripts/evaluate_extraction.py`). The baseline `rules` is a keyword method with no AI.

**Metrics.** *Recall*: share of gold tasks found. *Type accuracy*: of the gold tasks found, the share tagged with the right Frontend/Backend/DevOps type. *Precision*: share of produced tasks that match some gold task. *1st-try*: output was valid without a retry. *sec*: average seconds per PRD.

| Model | Size | Success | 1st-try | Recall | Type acc. | Precision | Tasks/PRD | sec |
|---|---|---|---|---|---|---|---|---|
| rules (no AI) | – | 1.00 | 1.00 | 0.79 | 0.84 | 1.00 | 4.4 | 0.0 |
| llama3.2 | 3B | 1.00 | 1.00 | 0.94 | 0.78 | 0.91 | 7.1 | 11.1 |
| **qwen2.5** | **3B** | 1.00 | 1.00 | 0.92 | **0.91** | **0.94** | 7.7 | 13.0 |
| llama3.1 | 8B | 1.00 | 1.00 | **0.96** | 0.85 | 0.90 | 7.8 | 23.9 |
| mistral-nemo | 12B | 1.00 | 1.00 | 0.90 | 0.89 | 0.91 | 8.4 | 37.7 |

**Reading the results**
- Every AI model finds more of the expected tasks than the no-AI baseline (recall 0.90–0.96 vs 0.79). That is the case for using a language model at all.
- Constrained JSON output plus validation made every response usable on the first try; no model failed on any PRD.
- **Bigger is not better here.** The two 3B models match or beat the 8B and 12B models on type accuracy and precision while running 2–3× faster. We therefore default to **qwen2.5:3b** (best type accuracy and precision, 13 s per PRD). Small models are also the point of the project: they run on a laptop.

**Caveats (please state these in the viva)**
1. **Run-to-run variance.** The experiment was run twice. Recall and type accuracy moved by up to about 0.06 for the same model (e.g. mistral-nemo recall 0.96 → 0.90, llama3.2 type accuracy 0.81 → 0.78). Differences smaller than ~0.06 between models are therefore **not significant**; only the gap to the no-AI baseline in recall and the speed differences are clear. Multiple seeds per model would be the proper next step.
2. **Keyword matching is a proxy.** A gold task counts as found if a produced task contains its keywords. This favours methods that copy the PRD's own words, which is why the no-AI baseline scores a perfect precision. A human rating of task quality would be better and has not been done.
3. **12 PRDs written by us.** The gold answers reflect our judgement of what a good breakdown looks like; the dataset is small.
4. The first run's "1st-try" column was wrong because of a counting bug in the script (it accumulated across PRDs). It was fixed and the experiment re-run; only the corrected numbers are reported above.
5. Timings include model load and depend on the laptop; they are indicative only.

## 2. Allocation: does the optimizer beat the simple methods?

**Setup.** 200 randomly generated scenarios (3–8 developers with random roles and capacities 12–24 points; 8–30 tasks with random sizes, priorities and types; seed 42) (`backend/scripts/benchmark_allocators.py`, output `results/allocator_benchmark.csv`).

| Method | Spread ↓ | Busiest load ↓ | Developers over capacity ↓ | Tasks left unassigned |
|---|---|---|---|---|
| random | 20.30 | 23.68 | 1.01 | 3.17 |
| round-robin | 18.10 | 22.61 | 0.93 | 3.17 |
| greedy (midterm method) | 16.07 | 21.75 | 0.89 | 3.17 |
| **CP-SAT optimizer** | **11.50** | **15.19** | **0.00** | 5.16 |

- Spread is **28 % lower than greedy** (11.5 vs 16.1) and the busiest developer carries 30 % less (15.2 vs 21.8).
- The optimizer **never exceeds capacity**; the other three overload about one developer per scenario because they ignore capacity.
- It leaves about 2 more tasks unassigned on average. That is deliberate: when the team lacks capacity it holds back the lowest-priority work and flags it instead of overloading someone.
- The optimizer took about 5 ms per scenario on average, so speed is not a concern at this size.
- **Limitation:** scenarios are synthetic. They show the method works as designed, not how it performs on real teams.

## 3. Learning from Team Lead overrides

**Setup.** 100 simulated leads, each with hidden preferences (a theme such as payments or email always goes to one developer). Each round is a new PRD of 9 tasks; the lead corrects every suggestion that disagrees and those corrections become training data (`backend/scripts/benchmark_learning.py`, `results/learning_benchmark.csv`).

| Round | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Agreement, no learning | 0.35 | 0.32 | 0.35 | 0.31 | 0.32 | 0.33 | 0.32 | 0.35 |
| Agreement, with learning | 0.36 | 0.60 | 0.65 | 0.67 | 0.68 | 0.67 | 0.67 | 0.69 |

- Without learning, agreement stays near chance (about 33 % with 3 developers). With learning it roughly **doubles after one round of corrections**.
- The heaviest developer's load is **identical** with and without learning (7.8 points), confirming learning never trades away balance.
- It plateaus near 68 % rather than 100 % by design: balance outranks preference.
- **Limitation:** the lead is simulated, with perfectly consistent preferences. Real leads are less consistent.

## 4. Software quality

- **68 automated backend tests**, about 89 % line coverage of `backend/app` (`cd backend && python -m pytest --cov=app`). They cover allocation, planning, extraction, login and roles, company separation, projects, Jira requests, settings encryption and uploads.
- **Real-browser tests** (`e2e/`): a script drives Chrome through sign-up, adding people, creating a project, adding a document, extracting, auto-assigning, **drag and drop**, the task pop-up, sprint plan, project team, sending to Jira, settings, and the invite flow, then repeats as a member, a viewer, a lead and the platform admin to check what each may see and do. **87 of 87 checks passed** against a fresh Docker stack with PostgreSQL (three scripts: full flow, deep audit, invite flow). A fourth script saves screenshots in light, dark and phone width so the screens can be reviewed by eye.
- **Access control is tested, not assumed:** viewers and members are refused edit actions by the server, companies cannot read each other's data, and the last admin cannot be removed.
- **Live Jira check (twice):** the flow was run against a real Jira site. The first run exposed a bug (dependency links in the wrong direction), which was fixed and covered by a regression test. The second run used credentials entered through Settings: the address was cleaned automatically, the token was saved encrypted and never returned, tickets were created and assigned to a real account, and sending again created nothing new.
- A CI workflow definition (backend tests, front-end lint and build) exists in the project folder but is deliberately **not published** to GitHub; run the same checks by hand with the commands in `README.md`.
- Persistence verified by restarting the server and reading the data back (SQLite and PostgreSQL).

## 4b. Usability audit: defects found by clicking everything, and fixed

The deep audit (`e2e/deep_audit.mjs`) plus reading each screen found these real problems. Each was fixed and is now covered by a check or test.

| # | What was wrong | How it was found | Fix |
|---|---|---|---|
| 1 | Dependency links in Jira pointed the wrong way | Reading real tickets back from Jira | Swapped the sides; regression test |
| 2 | Pressing Extract or Approve twice created duplicates (midterm app) | Clicking twice | Documents are edited, not recreated; Jira sync only creates missing tickets |
| 3 | Switching company kept showing the old company's data | Audit with a user in two companies | Data reloads on switch |
| 4 | A suspended company's admin saw a broken empty app | Audit | Clear "workspace suspended" page |
| 5 | Removing a role people still had stranded them | Reading the Settings flow | Refused with the names of those affected |
| 6 | Tasks that don't fit anyone's free days sat unassigned with no explanation and a button that did nothing | Audit with extra documents | Plain-words warning with what to do; button shows the count |
| 7 | The "Send to Jira" pop-up never said where tickets go or whether Jira was even connected | Reading the pop-up | Shows connected project or "simulated"; ticket numbers link to Jira |
| 8 | Viewers and members saw a progress menu the server would refuse | Role walk-through | Disabled with an explanation |
| 9 | Deleting used the browser's plain pop-up | Reading the code | In-app confirmation that explains the effect |
| 10 | No way to rename or delete a project, or edit a document's text | Walking every screen | Added |
| 11 | An expired login showed a vague error | Tampered the stored login in the audit | Returns to sign-in with a message |
| 12 | The offline reader's task titles were clumsy ("The orders page display…") | Reading the board | Titles like "Orders page: display all orders…" |

This is the project's strongest evidence of rigour: the defects were found by testing the real product, not guessed.

## 5. Not yet evaluated

- **User study** (time saved, perceived usefulness): protocol in `docs/IMPACT_AND_SDG.md`, no data collected yet.
- **Human rating** of extracted-task quality.
- Several runs per model for confidence intervals.
