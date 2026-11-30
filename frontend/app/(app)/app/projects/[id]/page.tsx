"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Skeleton, Tabs } from "@/components/ui";
import { Board, ProjectDetail } from "@/lib/api";
import { useApi } from "@/lib/hooks";

import { BoardPanel } from "./BoardPanel";
import { PlanPanel } from "./PlanPanel";
import { PrdsPanel } from "./PrdsPanel";
import { TeamPanel } from "./TeamPanel";

type Tab = "board" | "prds" | "plan" | "team";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const pid = Number(id);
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
      <div className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
        {p.description && <p className="mt-1 max-w-2xl text-sm text-muted">{p.description}</p>}
      </div>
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
