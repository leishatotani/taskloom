"use client";

import { Check, Copy, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Avatar, Badge, Button, Card, ConfirmDialog, Field, Input, PageHeader, Select, Skeleton, Spinner, Tabs } from "@/components/ui";
import { AccessInfo, AccessRole, api, AuditEntry, Settings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

type Tab = "general" | "roles" | "jira" | "ai" | "access" | "activity";
const SECTION = "space-y-5 max-w-xl";

function General({ s, save }: { s: Settings; save: (b: object, ok?: string) => Promise<unknown> }) {
  const [name, setName] = useState(s.name);
  const [medium, setMedium] = useState(+(s.days_per_point * 3).toFixed(2));
  const [sprint, setSprint] = useState(s.sprint_days);
  return (
    <div className={SECTION}>
      <Field label="Workspace name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="How long does a “Medium” task take?" hint={`In working days. Tiny ≈ ${(medium / 3).toFixed(1)}d, Small ≈ ${(medium * 2 / 3).toFixed(1)}d, Medium ≈ ${medium}d, Large ≈ ${(medium * 5 / 3).toFixed(1)}d, Very large ≈ ${(medium * 8 / 3).toFixed(1)}d. This turns task sizes into days everywhere in the app.`}>
        <Input type="number" min={0.5} max={15} step={0.5} value={medium} onChange={(e) => setMedium(Number(e.target.value))} />
      </Field>
      <Field label="Working days in a sprint"><Input type="number" min={1} max={30} value={sprint} onChange={(e) => setSprint(Number(e.target.value))} /></Field>
      <Button onClick={() => save({ name, days_per_point: medium / 3, sprint_days: sprint }, "Saved")}>Save</Button>
    </div>
  );
}

function Roles({ s, save }: { s: Settings; save: (b: object, ok?: string) => Promise<unknown> }) {
  const [roles, setRoles] = useState(s.roles);
  const [add, setAdd] = useState("");
  const push = () => { const r = add.trim(); if (r && !roles.some((x) => x.toLowerCase() === r.toLowerCase())) setRoles([...roles, r]); setAdd(""); };
  return (
    <div className={SECTION}>
      <p className="text-sm text-muted">Roles describe the kind of work someone does, such as Frontend, QA or Data. The AI tags every task with one of these, and tasks only go to people with a matching role.</p>
      <div className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <span key={r} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium">
            {r}<button onClick={() => roles.length > 1 && setRoles(roles.filter((x) => x !== r))} aria-label={`Remove ${r}`} className="text-muted hover:text-danger"><X size={14} /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2"><Input value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), push())} placeholder="New role, e.g. Data" /><Button variant="secondary" onClick={push}><Plus size={16} />Add</Button></div>
      <Button onClick={() => save({ roles }, "Roles saved")}>Save roles</Button>
      <p className="text-xs text-muted">If you remove a role someone already has, edit that person on the People page.</p>
    </div>
  );
}

function Jira({ s, save }: { s: Settings; save: (b: object, ok?: string) => Promise<unknown> }) {
  const j = s.jira!;
  const [f, setF] = useState({ base_url: j.base_url, email: j.email, token: "", project_key: j.project_key });
  const [projects, setProjects] = useState<{ key: string; name: string }[]>([]);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const check = async () => {
    setBusy(true);
    const r = await attempt(() => api<{ ok: boolean; user?: string; projects?: { key: string; name: string }[]; error?: string }>("/api/settings/jira/test", { method: "POST", json: f }));
    setBusy(false);
    if (!r) return;
    if (r.ok) { setProjects(r.projects ?? []); setTest({ ok: true, text: `Connected as ${r.user}. Pick the project tickets should go into.` }); }
    else setTest({ ok: false, text: r.error ?? "Could not connect." });
  };

  return (
    <div className={SECTION}>
      <p className="text-sm text-muted">Connect Jira so approved tasks become real tickets. The access key is stored encrypted and is never shown again.</p>
      <Field label="Jira address" hint="Paste the address of your Jira site. Extra bits on the end are ignored."><Input value={f.base_url} onChange={set("base_url")} placeholder="https://your-company.atlassian.net" /></Field>
      <Field label="Your Jira email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
      <Field label="Access key (API token)" hint="Create one at id.atlassian.com → Security → API tokens."><Input type="password" value={f.token} onChange={set("token")} placeholder={j.token_set ? "•••••••• saved. Type only to replace it" : "Paste your token"} autoComplete="off" /></Field>
      <div className="flex items-center gap-3"><Button variant="secondary" onClick={check} disabled={busy}>{busy ? <Spinner /> : "Test connection"}</Button>{test && <span className={`text-sm ${test.ok ? "text-ok" : "text-danger"}`}>{test.text}</span>}</div>
      <Field label="Project for new tickets" hint="Tickets are created in this Jira project.">
        {projects.length ? (
          <Select value={f.project_key} onChange={set("project_key")}><option value="">Choose a project…</option>{projects.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.key})</option>)}</Select>
        ) : <Input value={f.project_key} onChange={set("project_key")} placeholder="Run “Test connection” to pick from a list" />}
      </Field>
      <Button onClick={() => save({ jira: f }, "Jira settings saved").then(() => setF({ ...f, token: "" }))}>Save Jira settings</Button>
      {!j.token_set && <p className="text-xs text-muted">Until Jira is connected, “Send to Jira” only simulates tickets.</p>}
    </div>
  );
}

function AI({ s, save }: { s: Settings; save: (b: object, ok?: string) => Promise<unknown> }) {
  const a = s.ai!;
  const [mode, setMode] = useState<"rules" | "llm">(a.mode === "llm" ? "llm" : "rules");
  const [url, setUrl] = useState(a.base_url);
  const [model, setModel] = useState(a.model);
  const [models, setModels] = useState<string[]>([]);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const check = async () => {
    const r = await attempt(() => api<{ ok: boolean; models?: string[]; error?: string }>("/api/settings/ai/test", { method: "POST", json: { base_url: url } }));
    if (!r) return;
    if (r.ok) { setModels(r.models ?? []); setTest({ ok: true, text: `Found ${r.models?.length ?? 0} model(s).` }); } else setTest({ ok: false, text: r.error ?? "Could not connect." });
  };
  const opt = (id: "rules" | "llm", title: string, text: string) => (
    <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${mode === id ? "border-primary bg-primary-soft" : "border-line"}`}>
      <input type="radio" checked={mode === id} onChange={() => setMode(id)} className="mt-1 accent-[var(--primary)]" />
      <span><span className="block text-sm font-medium">{title}</span><span className="text-sm text-muted">{text}</span></span>
    </label>
  );
  return (
    <div className={SECTION}>
      <p className="text-sm text-muted">Choose how requirements are turned into tasks.</p>
      {opt("rules", "Simple built-in reader", "Works anywhere with no setup. Good for clear, well-written requirements.")}
      {opt("llm", "AI model on my computer or server", "Understands messier documents. Your text never leaves your own machine. Needs Ollama or LM Studio running.")}
      {mode === "llm" && (
        <div className="space-y-4 rounded-xl border border-line p-4">
          <Field label="AI server address" hint="Ollama is usually http://localhost:11434/v1, LM Studio http://localhost:1234/v1."><Input value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <div className="flex items-center gap-3"><Button variant="secondary" onClick={check}>Test connection</Button>{test && <span className={`text-sm ${test.ok ? "text-ok" : "text-danger"}`}>{test.text}</span>}</div>
          <Field label="Model">{models.length ? <Select value={model} onChange={(e) => setModel(e.target.value)}>{!models.includes(model) && <option>{model}</option>}{models.map((m) => <option key={m}>{m}</option>)}</Select> : <Input value={model} onChange={(e) => setModel(e.target.value)} />}</Field>
        </div>
      )}
      <Button onClick={() => save({ ai: { mode, base_url: url, model } }, "AI settings saved")}>Save</Button>
    </div>
  );
}

function Access({ me }: { me: number }) {
  const { data, reload } = useApi<AccessInfo>("/api/access");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AccessRole>("member");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<{ user_id: number; name: string } | null>(null);
  const full = (p: string) => `${window.location.origin}${p}`;
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await attempt(() => api<{ link_path: string }>("/api/access/invite", { method: "POST", json: { email, role } }));
    if (r) { setLink(full(r.link_path)); setEmail(""); reload(); }
  };
  const desc: Record<AccessRole, string> = { admin: "everything, including settings", lead: "plans and assigns work", member: "sees and updates own tasks", viewer: "read-only" };
  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-sm text-muted">People who can sign in. This is separate from the People page, which lists who work can be assigned to. Matching emails connect the two.</p>
      <Card className="divide-y divide-line">
        {data?.users.map((u) => (
          <div key={u.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={u.name} size={30} /><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{u.name}{u.user_id === me && <Badge className="ml-2">You</Badge>}</div><div className="truncate text-xs text-muted">{u.email}</div></div>
            <Select value={u.role} className="h-9 w-32 text-sm" aria-label={`Role of ${u.name}`}
              onChange={async (e) => { if (await attempt(() => api(`/api/access/${u.user_id}`, { method: "PUT", json: { role: e.target.value } }), "Role updated")) reload(); }}>
              {(["admin", "lead", "member", "viewer"] as AccessRole[]).map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
            </Select>
            <button onClick={() => setRemoving(u)} aria-label={`Remove ${u.name}`} className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"><X size={15} /></button>
          </div>
        ))}
      </Card>
      <ConfirmDialog open={!!removing} title={`Remove ${removing?.name ?? ""}'s access?`} confirmLabel="Remove access" danger onClose={() => setRemoving(null)}
        onConfirm={async () => { if (removing && (await attempt(() => api(`/api/access/${removing.user_id}`, { method: "DELETE" }), "Access removed"))) reload(); setRemoving(null); }}>
        They won't be able to sign in to this workspace any more. Their person entry and past work stay.
      </ConfirmDialog>
      <Card className="p-5">
        <h3 className="mb-3 font-semibold">Invite someone</h3>
        <form onSubmit={invite} className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1"><Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></Field></div>
          <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value as AccessRole)} className="w-36">{(["admin", "lead", "member", "viewer"] as AccessRole[]).map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}</Select></Field>
          <Button type="submit">Create invite link</Button>
        </form>
        <p className="mt-2 text-xs text-muted">{role[0].toUpperCase() + role.slice(1)}: {desc[role]}.</p>
        {link && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-primary-soft p-3"><code className="min-w-0 flex-1 truncate text-xs">{link}</code><Button size="sm" variant="secondary" onClick={() => copy(link)}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</Button></div>
        )}
        {link && <p className="mt-2 text-xs text-muted">Send this link to them. It works once.</p>}
        {data && data.invites.length > 0 && <div className="mt-4 border-t border-line pt-3 text-xs text-muted">Waiting to join: {data.invites.map((i) => `${i.email} (${i.role})`).join(", ")}</div>}
      </Card>
    </div>
  );
}

function Activity() {
  const { data, loading } = useApi<AuditEntry[]>("/api/audit");
  if (loading) return <Skeleton className="h-48 max-w-3xl" />;
  return (
    <Card className="max-w-3xl divide-y divide-line">
      {data?.length === 0 && <p className="p-5 text-sm text-muted">Nothing recorded yet.</p>}
      {data?.map((a) => (
        <div key={a.id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 text-sm"><span className="font-medium">{a.user}</span><span className="text-muted">{a.action.replace(/[._]/g, " ")}</span><span className="min-w-0 flex-1 truncate text-muted">{a.detail}</span><time className="text-xs text-muted">{new Date(a.at).toLocaleString()}</time></div>
      ))}
    </Card>
  );
}

export default function SettingsPage() {
  const { can, settings, refreshSettings, user, ready } = useAuth();
  const [tab, setTab] = useState<Tab>("general");
  useEffect(() => { refreshSettings(); }, [refreshSettings]);
  if (ready && !can("admin")) return <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Only admins can open Settings.</p>;
  if (!settings || !settings.jira) return <Skeleton className="h-96" />;
  const save = async (body: object, ok?: string) => { const r = await attempt(() => api("/api/settings", { method: "PUT", json: body }), ok); await refreshSettings(); return r; };
  return (
    <>
      <PageHeader title="Settings" subtitle="Configure this workspace: roles, Jira, the AI model and who has access." />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "general", label: "General" }, { id: "roles", label: "Roles" }, { id: "jira", label: "Jira" }, { id: "ai", label: "AI model" }, { id: "access", label: "Access" }, { id: "activity", label: "Activity" }]} />
      <div className="pt-6">
        {tab === "general" && <General s={settings} save={save} />}
        {tab === "roles" && <Roles s={settings} save={save} />}
        {tab === "jira" && <Jira s={settings} save={save} />}
        {tab === "ai" && <AI s={settings} save={save} />}
        {tab === "access" && <Access me={user!.id} />}
        {tab === "activity" && <Activity />}
      </div>
    </>
  );
}
