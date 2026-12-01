"use client";

import { ArrowLeft, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button, ConfirmDialog, Dialog, Field, Input, Skeleton, Tabs, Textarea } from "@/components/ui";
import { api, Board, ProjectDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { attempt, useApi } from "@/lib/hooks";

import { BoardPanel } from "./BoardPanel";
import { PlanPanel } from "./PlanPanel";
import { PrdsPanel } from "./PrdsPanel";
import { TeamPanel } from "./TeamPanel";

type Tab = "board" | "prds" | "plan" | "team";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const pid = Number(id);
  const router = useRouter();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const project = useApi<ProjectDetail>(`/api/projects/${pid}`);
  const board = useApi<Board>(`/api/projects/${pid}/board`);
  const [tab, setTab] = useState<Tab>("board");
  const [version, setVersion] = useState(0);

  const reloadAll = () => { project.reload(); board.reload(); setVersion((v) => v + 1); };
  const setBoard = (b: Board) => { board.set(b); project.reload(); setVersion((v) => v + 1); };
  useEffect(() => { document.title = project.data ? `${project.data.name} · Taskloom` : "Taskloom"; }, [project.data]);

  if (project.error) return <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{project.error}</p>;
  if (!project.data || !board.data) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96" /></div>;
  const p = project.data;

  return (
    <>
      <Link href="/app/projects" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft size={15} />All projects</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          {p.description && <p className="mt-1 max-w-2xl text-sm text-muted">{p.description}</p>}
        </div>
        {can("lead") && <Button variant="secondary" size="sm" onClick={() => { setName(p.name); setDesc(p.description); setEditing(true); }}><Pencil size={14} />Edit project</Button>}
      </div>
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit project">
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => api(`/api/projects/${pid}`, { method: "PUT", json: { name, description: desc } }), "Project updated")) { setEditing(false); reloadAll(); } }}>
          <Field label="Project name"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="What is it about?"><Textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <div className="flex items-center justify-between pt-1">
            {can("admin") ? <Button type="button" variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" onClick={() => { setEditing(false); setDeleting(true); }}>Delete project…</Button> : <span />}
            <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button><Button type="submit" disabled={!name.trim()}>Save</Button></div>
          </div>
        </form>
      </Dialog>
      <ConfirmDialog open={deleting} title={`Delete “${p.name}”?`} confirmLabel="Delete project" danger onClose={() => setDeleting(false)}
        onConfirm={async () => { if (await attempt(() => api(`/api/projects/${pid}`, { method: "DELETE" }), "Project deleted")) router.push("/app/projects"); }}>
        This removes the project, its {p.prd_count} document{p.prd_count === 1 ? "" : "s"} and all {p.task_count} task{p.task_count === 1 ? "" : "s"} from Taskloom.
        {p.synced_count > 0 && <> <b className="text-fg">{p.synced_count} ticket{p.synced_count === 1 ? "" : "s"} already sent to Jira will stay in Jira</b>, so delete them there if you no longer need them.</>}
      </ConfirmDialog>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: "board", label: "Board", count: board.data.totals.tasks },
        { id: "prds", label: "Documents", count: p.prd_count },
        { id: "plan", label: "Sprint plan" },
        { id: "team", label: "Project team", count: p.team_size },
      ]} />
      <div className="pt-6">
        {tab === "board" && <BoardPanel board={board.data} setBoard={setBoard} projectId={pid} reloadAll={reloadAll} onGoTo={setTab} />}
        {tab === "prds" && <PrdsPanel project={p} reloadAll={reloadAll} />}
        {tab === "plan" && <PlanPanel projectId={pid} version={String(version)} />}
        {tab === "team" && <TeamPanel project={p} reloadAll={reloadAll} />}
      </div>
    </>
  );
}
