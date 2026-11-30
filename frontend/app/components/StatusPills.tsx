"use client";

import { useEffect, useState } from "react";

import { getHealth, Health } from "@/lib/api";

const EXTRACTOR: Record<Health["extractor"], string> = {
  llm: "AI model",
  rules: "Offline rules",
  mock: "Demo data",
};

export function StatusPills() {
  const [h, setH] = useState<Health | null | undefined>(undefined);

  useEffect(() => {
    getHealth().then(setH).catch(() => setH(null));
  }, []);

  if (h === undefined) return null;
  if (h === null)
    return (
      <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200">
        Backend not reachable
      </span>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
      <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-700 ring-1 ring-inset ring-indigo-200">
        Extractor: {EXTRACTOR[h.extractor]}
        {h.extractor === "llm" ? ` · ${h.model}` : ""}
      </span>
      <span
        className={`rounded-full px-3 py-1 ring-1 ring-inset ${
          h.jira_configured
            ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
            : "bg-slate-100 text-slate-600 ring-slate-200"
        }`}
      >
        Jira: {h.jira_configured ? `connected (${h.jira_project})` : "demo mode"}
      </span>
      <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600 ring-1 ring-inset ring-slate-200">
        Database: {h.database}
      </span>
    </div>
  );
}
