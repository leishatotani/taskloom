# Impact and SDG alignment

## Who benefits
Team Leads / engineering managers / scrum masters of small and mid-size software teams, especially where requirements are confidential (the AI runs locally), and student project teams with few developers.

## What the system changes (measurable)
| Indicator | How it is measured | Source |
|---|---|---|
| Planning time per PRD | stopwatch: manual breakdown + assignment vs. tool + review | pilot (below) |
| Workload fairness | spread / std-dev of per-developer points | `results/allocator_benchmark.csv` (generated) and pilot PRDs |
| Overload events | developers pushed over capacity | same |
| Task coverage / role accuracy | recall and type accuracy vs gold tasks | `results/extraction_eval.json` |
| Lead trust / usefulness | 1–5 survey after use | pilot survey (below) |

## SDG mapping
- **SDG 8 – Decent work and economic growth (target 8.2 productivity through technology; 8.8 safe working conditions).** Fair workload distribution reduces overload and burnout on engineering teams; automation of routine planning raises productivity. Indicator: overload events and spread (above).
- **SDG 9 – Industry, innovation and infrastructure (target 9.5 enhance technological capabilities / 9.c access to technology).** Runs offline on a laptop with free, open tooling, so small teams without cloud-AI budgets can use it. Indicator: runs on a single laptop; no per-use cost.
- **SDG 12/16 are not claimed** — they would be a stretch.

## Pilot protocol (to be run with real people — results below are intentionally empty)
1. Recruit 3–5 people who have planned work for a team (project leads from your batch are fine). Get their consent to share anonymised numbers.
2. Give each the same 2 PRDs from `backend/eval/prd_dataset.json` (or their own) and a team of 5 with roles and capacity.
3. **Manual condition:** they write the tasks and assign them in a spreadsheet; time it.
4. **Tool condition:** they paste the PRD, review/edit the suggestion, approve; time it. Count how many assignments they changed.
5. Compute spread and overload for both outcomes; collect the survey:
   - "The extracted tasks were accurate" (1–5)
   - "The suggested allocation was fair" (1–5)
   - "I would use this in my team" (1–5)
   - free text: what was wrong or missing?

### Results (fill in from the real sessions — do not estimate)
| Participant | Manual time (min) | Tool time (min) | Assignments changed | Spread manual | Spread tool | Survey (acc/fair/use) |
|---|---|---|---|---|---|---|
| P1 | | | | | | |
| P2 | | | | | | |
| P3 | | | | | | |

## Limitations of the impact claim
Until the table above is filled with real data, the impact is **supported by benchmarks and simulations, not by user evidence**. Say that plainly in the report and the viva.
