"use client";

import { useCallback, useEffect, useState } from "react";

import { addDeveloper, deleteDeveloper, DevType, Developer, getTeam, syncTeamWithJira, updateDeveloper } from "@/lib/api";

const ROLES: DevType[] = ["Frontend", "Backend", "DevOps"];

export function TeamTab() {
  const [team, setTeam] = useState<Developer[]>([]);
  const [name, setName] = useState("");
  const [role, setRole] = useState<DevType>("Backend");
  const [cap, setCap] = useState(20);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setTeam(await getTeam());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    getTeam().then(setTeam).catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, []);

  const wrap = async (fn: () => Promise<unknown>) => {
    setMsg(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-medium">Team &amp; capacity</h2>
        <button
          onClick={() =>
            wrap(async () => {
              const r = await syncTeamWithJira();
              const ok = r.filter((x) => x.jira_account_id).length;
              setMsg(`Linked ${ok}/${r.length} developers to Jira accounts.`);
            })
          }
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50"
        >
          Link to Jira accounts
        </button>
      </div>
      {msg && <p className="mb-3 text-sm text-zinc-600">{msg}</p>}
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-400">
          <tr>
            <th className="py-2 font-medium">Name</th>
            <th className="py-2 font-medium">Role</th>
            <th className="py-2 font-medium">Capacity / sprint (pts)</th>
            <th className="py-2 font-medium">Jira</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {team.map((d) => (
            <tr key={d.id}>
              <td className="py-2">{d.name}</td>
              <td className="py-2">
                <select
                  value={d.role}
                  onChange={(e) => wrap(() => updateDeveloper(d.id, { ...d, role: e.target.value as DevType }))}
                  className="rounded border border-zinc-300 px-2 py-1"
                >
                  {ROLES.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </td>
              <td className="py-2">
                <input
                  type="number"
                  min={0}
                  defaultValue={d.capacity_points}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v !== d.capacity_points) wrap(() => updateDeveloper(d.id, { ...d, capacity_points: v }));
                  }}
                  className="w-20 rounded border border-zinc-300 px-2 py-1"
                />
              </td>
              <td className="py-2 text-xs">{d.jira_account_id ? "linked" : <span className="text-zinc-400">not linked</span>}</td>
              <td className="py-2 text-right">
                <button onClick={() => wrap(() => deleteDeveloper(d.id))} className="text-xs text-red-600 hover:underline">
                  remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          wrap(async () => {
            await addDeveloper({ name: name.trim(), role, capacity_points: cap });
            setName("");
          });
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New developer name"
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
        <select value={role} onChange={(e) => setRole(e.target.value as DevType)} className="rounded-lg border border-zinc-300 px-2 py-2 text-sm">
          {ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <input type="number" min={0} value={cap} onChange={(e) => setCap(Number(e.target.value))}
          className="w-20 rounded-lg border border-zinc-300 px-2 py-2 text-sm" />
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500">Add</button>
      </form>
    </section>
  );
}
