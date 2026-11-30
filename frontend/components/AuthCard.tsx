import Link from "next/link";
import { ReactNode } from "react";

import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b from-primary-soft to-transparent" />
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <Link href="/" className="mb-8"><Logo size={36} /></Link>
      <div className="fade-up w-full max-w-md rounded-2xl border border-line bg-surface p-7 shadow-pop">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-5 text-sm text-muted">{footer}</div>}
    </div>
  );
}
