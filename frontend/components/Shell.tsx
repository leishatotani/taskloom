"use client";

import { CheckSquare, FolderKanban, LogOut, Menu, Settings, Shield, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";

import { useAuth } from "@/lib/auth";

import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Avatar, Badge, cx, Select, Skeleton } from "./ui";

const ROLE_LABEL = { admin: "Admin", lead: "Lead", member: "Member", viewer: "Viewer" } as const;

export function Shell({ children }: { children: ReactNode }) {
  const { ready, user, workspaces, current, role, can, signOut, switchWorkspace } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (ready && !user) router.replace("/login"); }, [ready, user, router]);
  useEffect(() => setOpen(false), [path]);

  if (!ready || !user)
    return <div className="mx-auto max-w-5xl space-y-4 p-10"><Skeleton className="h-10 w-48" /><Skeleton className="h-64 w-full" /></div>;

  const suspended = workspaces.filter((w) => w.suspended);
  if (!current && !user.is_superadmin)
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <Logo />
        <h1 className="mt-8 text-xl font-semibold">{suspended.length ? "This workspace is suspended" : "You're not in a workspace yet"}</h1>
        <p className="mt-2 text-sm text-muted">
          {suspended.length
            ? `Access to ${suspended.map((w) => w.workspace_name).join(", ")} has been paused by the platform administrator. Your data is safe. Please contact support to reactivate it.`
            : "Ask an admin to invite you, or create a new workspace for your team."}
        </p>
        <div className="mt-6 flex gap-2">
          {!suspended.length && <Link href="/signup" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg">Create a workspace</Link>}
          <button onClick={signOut} className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">Sign out</button>
        </div>
      </div>
    );

  const nav = [
    ...(current ? [
      { href: "/app/projects", label: "Projects", icon: FolderKanban },
      { href: "/app/my-tasks", label: "My tasks", icon: CheckSquare },
      { href: "/app/people", label: "People", icon: Users },
    ] : []),
    ...(can("admin") ? [{ href: "/app/settings", label: "Settings", icon: Settings }] : []),
    ...(user.is_superadmin ? [{ href: "/app/platform", label: "Platform", icon: Shield }] : []),
  ];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5"><Link href="/app"><Logo /></Link></div>
      <nav className="flex-1 space-y-1 px-3">
        {nav.map((n) => {
          const on = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href}
              className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors", on ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-fg")}>
              <n.icon size={18} />{n.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-line p-4">
        <div className="flex items-center gap-3">
          <Avatar name={user.name} size={34} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user.name}</div>
            <div className="truncate text-xs text-muted">{user.email}</div>
          </div>
          <button onClick={signOut} title="Sign out" aria-label="Sign out" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg"><LogOut size={17} /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-line bg-surface lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-surface shadow-pop">{sidebar}</aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:px-8">
          <button onClick={() => setOpen(!open)} className="rounded-lg p-2 text-muted hover:bg-surface-2 lg:hidden" aria-label="Menu">{open ? <X size={20} /> : <Menu size={20} />}</button>
          {current ? (
            workspaces.length > 1 ? (
              <Select value={current.workspace_id} onChange={(e) => switchWorkspace(Number(e.target.value))} className="h-9 w-auto max-w-[14rem] font-medium" aria-label="Workspace">
                {workspaces.filter((w) => !w.suspended).map((w) => <option key={w.workspace_id} value={w.workspace_id}>{w.workspace_name}</option>)}
              </Select>
            ) : <span className="truncate font-medium">{current.workspace_name}</span>
          ) : <span className="font-medium text-muted">Platform console</span>}
          {role && <Badge tone={role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[role]}</Badge>}
          <div className="ml-auto"><ThemeToggle /></div>
        </header>
        <main className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
