"use client";

import { useEffect, useState } from "react";

import { allocatePortfolio, listPrds, Method, PortfolioResult, PrdSummary } from "@/lib/api";

export function PortfolioTab() {
  const [prds, setPrds] = useState<PrdSummary[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [method, setMethod] = useState<Method>("optimal");
  const [result, setResult] = useState<PortfolioResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    listPrds().then(setPrds).catch((e) => setErr(String(e)));
  }, []);

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const maxLoad = Math.max(1, ...(result?.loads.map((l) => l.assigned_points) ?? [1]));

  const run = async () => {
    setErr(null);
    try {
      setResult(await allocatePortfolio(picked, method));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 font-medium">Allocate several PRDs together</h2>
      <p className="mb-3 text-sm text-zinc-500">
        Pick PRDs that already have extracted tasks. The whole team is balanced across all of them at once.
      </p>
      {prds.length === 0 && <p className="text-sm text-zinc-400">No PRDs yet — create some on the Plan tab.</p>}
      <ul className="mb-3 space-y-1">
        {prds.map((p) => (
          <li key={p.id}>
            <label className={`flex items-center gap-2 text-sm ${p.n_tasks === 0 ? "text-zinc-300" : ""}`}>
              <input type="checkbox" disabled={p.n_tasks === 0} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
              #{p.id} {p.title} <span className="text-xs text-zinc-400">({p.n_tasks} tasks)</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <select value={method} onChange={(e) => setMethod(e.target.value as Method)} className="rounded-lg border border-zinc-300 px-2 py-2 text-sm">
          <option value="optimal">CP-SAT optimizer</option>
          <option value="greedy">Greedy</option>
          <option value="round_robin">Round-robin</option>
          <option value="random">Random</option>
        </select>
        <button onClick={run} disabled={picked.length < 1}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40">
          Allocate {picked.length || ""} PRD{picked.length === 1 ? "" : "s"}
        </button>
      </div>
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      {result && (
        <div className="mt-4">
          <p className="mb-2 text-sm text-zinc-600">
            {result.n_tasks} tasks · spread {result.stats.spread} pts · std dev {result.stats.stdev} · unassigned {result.unassigned.length}
          </p>
          <div className="space-y-1.5">
            {result.loads.map((l) => (
              <div key={l.developer_id} className="flex items-center gap-2 text-sm">
                <span className="w-16 shrink-0 truncate text-zinc-600">{l.name}</span>
                <div className="h-4 flex-1 overflow-hidden rounded bg-zinc-100">
                  <div className="h-full bg-indigo-500" style={{ width: `${(l.assigned_points / maxLoad) * 100}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right tabular-nums text-zinc-500">{l.assigned_points}pt/{l.task_count}t</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
