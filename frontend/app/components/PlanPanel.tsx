"use client";

import { useEffect, useState } from "react";

import { Developer, getPlan, Plan, Task } from "@/lib/api";

export function PlanPanel({
  prdId, tasks, developers, refreshKey,
}: { prdId: number; tasks: Task[]; developers: Developer[]; refreshKey: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPlan(prdId)
      .then((p) => !cancelled && (setPlan(p), setErr(null)))
      .catch((e) => !cancelled && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [prdId, refreshKey]);

  const title = (id: string) => tasks.find((t) => t.id === id)?.title ?? id;
  const dev = (id: string) => developers.find((d) => d.id === id)?.name ?? id;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 font-medium">Sprint plan &amp; critical path</h2>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {plan && !plan.dependencies.ok && (
        <p className="rounded bg-red-50 p-3 text-sm text-red-700">
          Dependency problems found: {plan.dependencies.cycles.length} cycle(s), {plan.dependencies.unknown.length} unknown
          reference(s).
        </p>
      )}
      {plan?.critical_path && (
        <p className="mb-3 text-sm text-zinc-600">
          <span className="font-medium">Critical path</span> ({plan.critical_path.points} pts — the longest chain that
          limits project length):{" "}
          <span className="font-mono text-xs">{plan.critical_path.path.join(" → ")}</span>
        </p>
      )}
      {plan?.schedule && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plan.schedule.sprints.map((s) => (
            <div key={s.sprint} className="rounded-lg border border-zinc-200 p-3">
              <div className="mb-2 flex justify-between text-sm font-medium">
                <span>Sprint {s.sprint}</span>
                <span className="text-zinc-400">{s.points} pts</span>
              </div>
              <ul className="space-y-1 text-xs">
                {s.tasks.map((t) => (
                  <li key={t.task_id} className="flex justify-between gap-2">
                    <span className="truncate" title={title(t.task_id)}>
                      <span className="font-mono text-zinc-400">{t.task_id}</span> {title(t.task_id)}
                    </span>
                    <span className="shrink-0 text-zinc-500">{dev(t.developer_id)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {plan.schedule.n_sprints === 0 && <p className="text-sm text-zinc-500">Allocate tasks to see a sprint plan.</p>}
        </div>
      )}
      {plan?.schedule && plan.schedule.unscheduled.length > 0 && (
        <p className="mt-3 text-sm text-amber-700">
          Not scheduled (unassigned): {plan.schedule.unscheduled.join(", ")}
        </p>
      )}
    </section>
  );
}
