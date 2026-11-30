"use client";

import { useState } from "react";

import { ComparePanel } from "./components/ComparePanel";
import { HowItWorks } from "./components/HowItWorks";
import { LearningBadge } from "./components/LearningBadge";
import { PlanPanel } from "./components/PlanPanel";
import { PortfolioTab } from "./components/PortfolioTab";
import { StatusPills } from "./components/StatusPills";
import { TeamTab } from "./components/TeamTab";
import {
  allocate,
  approve,
  createPrd,
  DevType,
  extract,
  Method,
  PRDView,
  reassign,
  uploadPrd,
} from "@/lib/api";

const SAMPLE_PRD = `Users must be able to create an account with email and password, log in, and stay logged in across sessions. Passwords must be stored securely (hashed). Logged-in users can view and edit a basic profile page (name, avatar). The service must ship with a CI pipeline that runs tests on every pull request, and it must be deployed with secrets kept out of source control.`;

const TYPE_BADGE: Record<DevType, string> = {
  Frontend: "bg-sky-100 text-sky-700 ring-1 ring-inset ring-sky-600/20",
  Backend: "bg-emerald-100 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
  DevOps: "bg-amber-100 text-amber-700 ring-1 ring-inset ring-amber-600/20",
};

const TYPE_BAR: Record<DevType, string> = {
  Frontend: "bg-sky-500",
  Backend: "bg-emerald-500",
  DevOps: "bg-amber-500",
};

const PRIORITY_TEXT: Record<string, string> = {
  Critical: "text-red-600 font-semibold",
  High: "text-orange-600 font-medium",
  Medium: "text-zinc-500",
  Low: "text-zinc-400",
};

export default function Home() {
  const [title, setTitle] = useState("User Authentication & Profiles");
  const [prd, setPrd] = useState(SAMPLE_PRD);
  const [view, setView] = useState<PRDView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"plan" | "team" | "portfolio">("plan");
  const [method, setMethod] = useState<Method>("optimal");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (label: string, fn: () => Promise<PRDView>) => {
    setBusy(label);
    setError(null);
    try {
      setView(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const onExtract = () =>
    run("extract", async () => {
      const { id } = file
        ? await uploadPrd(title || file.name, file)
        : await createPrd(title || "Untitled PRD", prd);
      return extract(id);
    });
  const onAllocate = () => view && run("allocate", () => allocate(view.id, method));
  const onReassign = (taskId: string, devId: string) =>
    view && run("reassign", () => reassign(view.id, taskId, devId || null));
  const onApprove = () => view && run("approve", () => approve(view.id));

  const assignmentFor = (taskId: string) => view?.assignments.find((a) => a.task_id === taskId);
  const jiraFor = (taskId: string) => view?.jira.find((j) => j.task_id === taskId);
  const isAllocated = !!view?.assignments.some((a) => a.developer_id);
  const maxLoad = Math.max(1, ...(view?.loads.map((l) => l.assigned_points) ?? [1]));

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
                PT
              </div>
              <div>
                <h1 className="text-lg font-semibold tracking-tight">PRD Task Planner</h1>
                <p className="text-sm text-slate-500">
                  Turn requirements into a fair, approved sprint plan and Jira tickets.
                </p>
              </div>
            </div>
            <StatusPills />
          </div>
          <nav className="mt-4 flex gap-6 text-sm">
            {([["plan", "Plan"], ["portfolio", "Multiple PRDs"], ["team", "Team"]] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`border-b-2 pb-3 font-medium transition-colors ${
                  tab === k
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6 space-y-6">
        {tab === "team" && <TeamTab />}
        {tab === "portfolio" && <PortfolioTab />}
        {tab === "plan" && (<>
        {!view && <HowItWorks />}
        {/* Step 1: PRD input */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <StepDot n={1} />
            <h2 className="font-medium">Product Requirements Document</h2>
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="PRD title"
            className="mb-3 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-400"
          />
          <textarea
            value={prd}
            onChange={(e) => setPrd(e.target.value)}
            rows={5}
            placeholder="Paste the PRD text here…"
            className="w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-400"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={onExtract}
              disabled={!!busy || (!prd.trim() && !file)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              {busy === "extract" ? "Extracting…" : "Extract tasks"}
            </button>
            <label className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-50">
              {file ? `File: ${file.name}` : "Upload PDF / .txt / .md"}
              <input
                type="file"
                accept=".pdf,.txt,.md,.markdown"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {file && (
              <button onClick={() => setFile(null)} className="text-sm text-zinc-500 hover:underline">
                clear file
              </button>
            )}
            <button
              onClick={() => setPrd(SAMPLE_PRD)}
              disabled={!!busy}
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-50 disabled:opacity-40"
            >
              Load sample
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
            <span className="ml-2 text-red-400">
              (is the API running on http://localhost:8000?)
            </span>
          </div>
        )}

        {view && (
          <>
            {/* Step 2: actions + balance */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <StepDot n={2} />
                  <h2 className="font-medium">
                    {view.tasks.length} tasks{" "}
                    {isAllocated ? "· allocation suggested" : "· not yet allocated"}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as Method)}
                    disabled={!!busy}
                    className="rounded-lg border border-zinc-300 px-2 py-2 text-sm"
                    title="Allocation method"
                  >
                    <option value="optimal">CP-SAT optimizer</option>
                    <option value="greedy">Greedy (LPT)</option>
                    <option value="round_robin">Round-robin</option>
                    <option value="random">Random</option>
                  </select>
                  <button
                    onClick={onAllocate}
                    disabled={!!busy}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
                  >
                    {busy === "allocate" ? "Allocating…" : "Suggest allocation"}
                  </button>
                  <button
                    onClick={onApprove}
                    disabled={!!busy || !isAllocated}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    {busy === "approve" ? "Creating…" : "Approve → Jira"}
                  </button>
                </div>
              </div>

              {isAllocated && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {/* Load bars */}
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">
                      Workload balance
                    </p>
                    <div className="space-y-1.5">
                      {view.loads.map((l) => (
                        <div key={l.developer_id} className="flex items-center gap-2 text-sm">
                          <span className="w-16 shrink-0 truncate text-zinc-600">{l.name}</span>
                          <div className="h-4 flex-1 overflow-hidden rounded bg-zinc-100">
                            <div
                              className={`h-full ${TYPE_BAR[l.role]}`}
                              style={{ width: `${(l.assigned_points / maxLoad) * 100}%` }}
                            />
                          </div>
                          <span className="w-16 shrink-0 text-right tabular-nums text-zinc-500">
                            {l.assigned_points}pt/{l.task_count}t
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Stats */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
                    <Stat label="Total effort" value={`${view.stats.total_points} pts`} />
                    <Stat label="Load spread" value={`${view.stats.spread} pts`} />
                    <Stat label="Std dev" value={`${view.stats.stdev}`} />
                    <Stat
                      label="Unassigned"
                      value={`${view.unassigned_task_ids.length}`}
                      warn={view.unassigned_task_ids.length > 0}
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Step 3: task table */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Pri</th>
                    <th className="px-4 py-3 font-medium">Eff</th>
                    <th className="px-4 py-3 font-medium">Task</th>
                    <th className="px-4 py-3 font-medium">Assignee</th>
                    <th className="px-4 py-3 font-medium">Jira</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {view.tasks.map((t) => {
                    const a = assignmentFor(t.id);
                    const j = jiraFor(t.id);
                    const eligible = view.developers.filter((d) => d.role === t.type);
                    return (
                      <tr key={t.id} className="hover:bg-zinc-50">
                        <td className="px-4 py-3 font-mono text-xs text-zinc-500">{t.id}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded px-2 py-0.5 text-xs font-medium ${TYPE_BADGE[t.type]}`}>
                            {t.type}
                          </span>
                        </td>
                        <td className={`px-4 py-3 text-xs ${PRIORITY_TEXT[t.priority] ?? ""}`}>
                          {t.priority}
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-500">{t.estimated_effort}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-800">{t.title}</div>
                          {t.dependencies.length > 0 && (
                            <div className="text-xs text-zinc-400">needs: {t.dependencies.join(", ")}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={a?.developer_id ?? ""}
                            onChange={(e) => onReassign(t.id, e.target.value)}
                            disabled={!!busy}
                            className={`rounded-md border px-2 py-1 text-sm outline-none ${
                              a?.developer_id
                                ? "border-zinc-300"
                                : "border-red-300 bg-red-50 text-red-600"
                            }`}
                          >
                            <option value="">— unassigned —</option>
                            {eligible.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          {j?.key ? (
                            <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs text-indigo-700">
                              {j.key}
                              {j.assigned_in_jira ? " ✓" : ""}
                            </span>
                          ) : j?.error ? (
                            <span className="text-xs text-red-500" title={j.error}>
                              failed
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            {view.approved && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                ✓ Approved — {view.jira.filter((j) => j.key).length} Jira issue(s) created.
              </div>
            )}

            {isAllocated && (
              <>
                <LearningBadge refreshKey={JSON.stringify(view.assignments)} />
                <PlanPanel
                  prdId={view.id}
                  tasks={view.tasks}
                  developers={view.developers}
                  refreshKey={JSON.stringify(view.assignments)}
                />
                <ComparePanel prdId={view.id} />
              </>
            )}
          </>
        )}
        </>)}
      </main>
    </div>
  );
}

function StepDot({ n }: { n: number }) {
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
      {n}
    </span>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${warn ? "text-red-600" : "text-zinc-800"}`}>
        {value}
      </div>
    </div>
  );
}
