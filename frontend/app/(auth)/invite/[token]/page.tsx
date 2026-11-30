"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AuthCard } from "@/components/AuthCard";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { api, SessionInfo } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface InviteInfo { workspace_name: string; email: string; role: string; has_account: boolean }

export default function Invite() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { signIn } = useAuth();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [bad, setBad] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<InviteInfo>(`/api/auth/invite/${token}`).then(setInfo).catch(() => setBad(true));
  }, [token]);

  if (bad)
    return (
      <AuthCard title="This invitation can't be used" subtitle="The link is invalid or has already been used. Ask your admin for a new one." footer={<Link href="/login" className="font-medium text-primary hover:underline">Go to sign in</Link>}>
        <span />
      </AuthCard>
    );
  if (!info) return <AuthCard title="Loading invitation…"><div className="flex justify-center py-6"><Spinner /></div></AuthCard>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api<SessionInfo>("/api/auth/accept-invite", { method: "POST", json: { token, name: name || info.email, password } });
      signIn(s);
      router.push("/app/projects");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept the invitation.");
      setBusy(false);
    }
  };

  return (
    <AuthCard title={`Join ${info.workspace_name}`} subtitle={`You've been invited as ${info.role === "admin" ? "an" : "a"} ${info.role}. Account: ${info.email}`}>
      <form onSubmit={submit} className="space-y-4">
        {!info.has_account && <Field label="Your name"><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label={info.has_account ? "Your existing password" : "Choose a password"} hint={info.has_account ? undefined : "At least 8 characters."}>
          <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? <Spinner /> : "Join workspace"}</Button>
      </form>
    </AuthCard>
  );
}
