"use client";

import { useEffect, useState } from "react";

import { getLearning, resetLearning } from "@/lib/api";

export function LearningBadge({ refreshKey }: { refreshKey: string }) {
  const [info, setInfo] = useState<{ n_overrides: number; per_developer: Record<string, number> } | null>(null);

  useEffect(() => {
    getLearning().then(setInfo).catch(() => setInfo(null));
  }, [refreshKey]);

  if (!info) return null;
  const detail = Object.entries(info.per_developer).map(([n, c]) => `${n}: ${c}`).join(", ");
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm text-zinc-600 shadow-sm">
      <span className="font-medium text-zinc-800">Learning from your edits:</span>
      {info.n_overrides === 0
        ? "nothing yet. Reassign a task and future suggestions will favour your choices (as a tie-breaker, never at the cost of balance)."
        : `${info.n_overrides} correction(s) remembered (${detail}).`}
      {info.n_overrides > 0 && (
        <button
          onClick={() => resetLearning().then(() => getLearning().then(setInfo))}
          className="ml-auto text-xs text-zinc-500 hover:underline"
        >
          forget
        </button>
      )}
    </div>
  );
}
