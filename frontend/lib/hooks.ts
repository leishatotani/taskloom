"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { api, ApiError } from "./api";
import { useAuth } from "./auth";

/** Load JSON from the API and keep it in state. `reload()` refetches; `set()` swaps in fresh data you already have. */
export function useApi<T>(path: string | null) {
  const { current } = useAuth();
  const workspaceKey = current?.workspace_id; // reload everything when the user switches company
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setLoading(!!path);
    setData(null);
    reload();
  }, [path, reload, workspaceKey]);

  return { data, error, loading, reload, set: setData };
}

/** Run an action; show a friendly error toast if it fails. Returns the result or undefined. */
export async function attempt<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (ok) toast.success(ok);
    return r;
  } catch (e) {
    toast.error(e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");
    return undefined;
  }
}
