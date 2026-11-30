"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";

export default function AppHome() {
  const router = useRouter();
  const { ready, user, current } = useAuth();
  useEffect(() => {
    if (!ready || !user) return;
    router.replace(current ? "/app/projects" : user.is_superadmin ? "/app/platform" : "/login");
  }, [ready, user, current, router]);
  return null;
}
