"use client";

import { useRouter } from "next/navigation";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { AccessRole, api, ApiError, session, SessionInfo, Settings, User, WorkspaceRef } from "./api";

interface AuthState {
  ready: boolean;
  user: User | null;
  workspaces: WorkspaceRef[];
  current: WorkspaceRef | null;
  role: AccessRole | null;
  settings: Settings | null;
  signIn: (s: SessionInfo) => void;
  signOut: () => void;
  switchWorkspace: (id: number) => void;
  refreshSettings: () => Promise<void>;
  can: (min: AccessRole) => boolean;
}

const RANK: Record<AccessRole, number> = { viewer: 1, member: 2, lead: 3, admin: 4 };
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceRef[]>([]);
  const [wsId, setWsId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  const current = useMemo(
    () => workspaces.find((w) => String(w.workspace_id) === wsId && !w.suspended) ?? workspaces.find((w) => !w.suspended) ?? null,
    [workspaces, wsId],
  );

  const refreshSettings = useCallback(async () => {
    if (!current) return setSettings(null);
    try {
      setSettings(await api<Settings>("/api/settings"));
    } catch {
      setSettings(null);
    }
  }, [current]);

  const apply = useCallback((s: SessionInfo) => {
    setUser(s.user);
    setWorkspaces(s.workspaces);
    const keep = s.workspaces.find((w) => String(w.workspace_id) === session.workspace && !w.suspended);
    const pick = keep ?? s.workspaces.find((w) => !w.suspended);
    session.workspace = pick ? String(pick.workspace_id) : null;
    setWsId(session.workspace);
  }, []);

  useEffect(() => {
    if (!session.token) { setReady(true); return; }
    api<SessionInfo>("/api/auth/me")
      .then(apply)
      .catch((e) => { if (e instanceof ApiError && e.status === 401) session.token = null; })
      .finally(() => setReady(true));
  }, [apply]);

  useEffect(() => {
    if (current) session.workspace = String(current.workspace_id);
    refreshSettings();
  }, [current, refreshSettings]);

  const value: AuthState = {
    ready, user, workspaces, current, role: current?.role ?? null, settings,
    signIn: (s) => { if (s.token) session.token = s.token; apply(s); },
    signOut: () => { session.token = null; session.workspace = null; setUser(null); setWorkspaces([]); setSettings(null); router.push("/login"); },
    switchWorkspace: (id) => { session.workspace = String(id); setWsId(String(id)); router.push("/app/projects"); },
    refreshSettings,
    can: (min) => !!current && RANK[current.role] >= RANK[min],
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
