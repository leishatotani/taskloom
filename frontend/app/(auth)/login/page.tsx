"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AuthCard } from "@/components/AuthCard";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { api, SessionInfo } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const DEMO = process.env.NEXT_PUBLIC_DEMO_HINTS === "1";
const DEMO_ACCOUNTS = [
  ["admin@northwind.demo", "Admin"], ["lena@northwind.demo", "Lead"], ["chen@northwind.demo", "Member"],
  ["vera@northwind.demo", "Viewer"], ["super@taskloom.local", "Platform admin"],
];

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (window.location.search.includes("expired")) setError("Your session ended. Please sign in again."); }, []);

  const submit = async (e: React.FormEvent, em = email, pw = password) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api<SessionInfo>("/api/auth/login", { method: "POST", json: { email: em, password: pw } });
      signIn(s);
      router.push(s.user.is_superadmin && s.workspaces.length === 0 ? "/app/platform" : "/app/projects");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your workspace." footer={<>New to Taskloom? <Link href="/signup" className="font-medium text-primary hover:underline">Create a workspace</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" /></Field>
        <Field label="Password"><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? <Spinner /> : "Sign in"}</Button>
      </form>
      {DEMO && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2 text-xs font-medium text-muted">Demo accounts (one click)</p>
          <div className="flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map(([em, label]) => (
              <button key={em} type="button" disabled={busy}
                onClick={(e) => submit(e, em, em.startsWith("super") ? "super-pass-123" : "demo-pass-123")}
                className="rounded-lg border border-line px-2.5 py-1 text-xs hover:bg-surface-2">{label}</button>
            ))}
          </div>
        </div>
      )}
    </AuthCard>
  );
}
