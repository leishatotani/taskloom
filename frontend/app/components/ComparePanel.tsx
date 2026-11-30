"use client";

import { useState } from "react";

import { compare, CompareRow, Method } from "@/lib/api";

const LABEL: Record<Method, string> = {
  optimal: "CP-SAT optimizer",
  greedy: "Greedy (LPT)",
  round_robin: "Round-robin",
  random: "Random",
};

export function ComparePanel({ prdId }: { prdId: number }) {
  const [rows, setRows] = useState<CompareRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    setErr(null);
    try {
      setRows((await compare(prdId)).methods);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const best = rows ? Math.min(...rows.map((r) => r.spread)) : 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-medium">Compare allocation methods</h2>
        <button onClick={load} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
          Run comparison
        </button>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {rows ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-zinc-400">
            <tr>
              <th className="py-2 font-medium">Method</th>
              <th className="py-2 font-medium">Spread</th>
              <th className="py-2 font-medium">Max load</th>
              <th className="py-2 font-medium">Std dev</th>
              <th className="py-2 font-medium">Over capacity</th>
              <th className="py-2 font-medium">Unassigned</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.method} className={r.spread === best ? "bg-emerald-50" : ""}>
                <td className="py-2 font-medium">{LABEL[r.method]}</td>
                <td className="py-2 tabular-nums">{r.spread}</td>
                <td className="py-2 tabular-nums">{r.max_load}</td>
                <td className="py-2 tabular-nums">{r.stdev}</td>
                <td className={`py-2 tabular-nums ${r.over_capacity ? "text-red-600" : ""}`}>{r.over_capacity}</td>
                <td className="py-2 tabular-nums">{r.unassigned}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-zinc-500">
          Runs all four methods on this PRD&apos;s tasks. Lower spread means a fairer split; the best row is highlighted.
        </p>
      )}
    </section>
  );
}
