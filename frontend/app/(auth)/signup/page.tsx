"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthCard } from "@/components/AuthCard";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { api, SessionInfo } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function Signup() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [f, setF] = useState({ workspace_name: "", name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api<SessionInfo>("/api/auth/signup", { method: "POST", json: f });
      signIn(s);
      router.push("/app/projects");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the workspace.");
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Create your workspace" subtitle="You'll be the admin. Invite your team afterwards." footer={<>Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Company or team name"><Input required autoFocus minLength={2} value={f.workspace_name} onChange={set("workspace_name")} placeholder="Northwind Labs" /></Field>
        <Field label="Your name"><Input required value={f.name} onChange={set("name")} autoComplete="name" /></Field>
        <Field label="Work email"><Input type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label="Password" hint="At least 8 characters."><Input type="password" required minLength={8} value={f.password} onChange={set("password")} autoComplete="new-password" /></Field>
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? <Spinner /> : "Create workspace"}</Button>
      </form>
    </AuthCard>
  );
}
