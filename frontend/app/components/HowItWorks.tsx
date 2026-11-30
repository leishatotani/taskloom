const STEPS = [
  { n: 1, title: "Paste a PRD", text: "Drop in the requirements text, or upload a PDF." },
  { n: 2, title: "Get tasks", text: "A local AI splits it into small jobs: Frontend, Backend or DevOps." },
  { n: 3, title: "Fair split", text: "An optimizer shares the jobs so nobody is overloaded." },
  { n: 4, title: "Approve", text: "You review and change anything, then tickets appear in Jira." },
];

export function HowItWorks() {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((s) => (
        <div key={s.n} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
            {s.n}
          </div>
          <div className="font-medium text-slate-900">{s.title}</div>
          <p className="mt-1 text-sm text-slate-500">{s.text}</p>
        </div>
      ))}
    </section>
  );
}
