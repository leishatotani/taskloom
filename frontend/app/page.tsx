import { ArrowRight, CalendarRange, FileText, GitBranch, KeyRound, Lock, Scale, ShieldCheck, Sparkles, UserCheck, Users, Workflow } from "lucide-react";
import Link from "next/link";

import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";

const STEPS = [
  { icon: FileText, title: "Add a requirements document", text: "Paste the text or upload a PDF. No special format needed." },
  { icon: Sparkles, title: "Get clear tasks", text: "An AI reads it and writes small, assignable tasks, each with a size, priority and what 'done' looks like." },
  { icon: Scale, title: "Share the work fairly", text: "Tasks go only to the people you pick for this project, matched to their role and skills, within the days they have." },
  { icon: GitBranch, title: "Approve and send to Jira", text: "You review and change anything. Only then are the tickets created, with dependencies linked." },
];

const FEATURES = [
  { icon: Users, title: "You choose who's on each project", text: "Pick the 4 people who work on this project out of 40. Give each a share of their time. Work never goes to anyone else." },
  { icon: Scale, title: "Fair by design", text: "The plan spreads work evenly, respects each person's available days, and flags clearly when the team can't cover a role." },
  { icon: Workflow, title: "Knows what comes first", text: "If a screen needs its data service first, the plan orders them that way and shows the longest chain that sets your finish date." },
  { icon: Lock, title: "Your documents stay with you", text: "Run the AI on your own computer or server. Requirements are never sent to an outside AI service." },
  { icon: UserCheck, title: "Learns from your corrections", text: "Move a task to someone else and Taskloom remembers. Similar tasks are offered to them next time, never at the cost of fairness." },
  { icon: CalendarRange, title: "Sprint plan included", text: "See what fits in each sprint, who does what, and which tasks are waiting on others." },
];

const ROLES = [
  { name: "Admin", text: "Connects Jira and the AI, defines roles and skills, invites people, sets who can do what.", tone: "bg-primary-soft text-primary" },
  { name: "Lead", text: "Creates projects, picks the team, reads PRDs, assigns work and sends approved tasks to Jira.", tone: "bg-ok-soft text-ok" },
  { name: "Member", text: "Sees their own tasks in plain words and updates their progress.", tone: "bg-warn-soft text-warn" },
  { name: "Viewer", text: "Can look at plans and progress, and can't change anything. Ideal for stakeholders.", tone: "bg-surface-2 text-muted" },
];

function BoardMock() {
  const cols = [
    { n: "Aria", r: "Frontend", p: 70, c: ["Orders table with filters", "Revenue chart"] },
    { n: "Chen", r: "Backend", p: 88, c: ["Accept card payments", "Send order email", "Cart API"] },
    { n: "Eli", r: "DevOps", p: 45, c: ["CI pipeline"] },
  ];
  return (
    <div className="float relative">
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-tr from-primary/25 via-violet-500/10 to-cyan-400/20 blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex items-center gap-1.5 border-b border-line bg-surface-2 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-danger/70" /><span className="h-2.5 w-2.5 rounded-full bg-warn/70" /><span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
          <span className="ml-3 text-xs text-muted">Online Store Revamp · Board</span>
        </div>
        <div className="border-b border-line bg-primary-soft px-4 py-2 text-xs text-primary">Work is evenly spread. Nobody is booked beyond their available days.</div>
        <div className="grid grid-cols-3 gap-3 p-4">
          {cols.map((col) => (
            <div key={col.n} className="rounded-xl bg-surface-2 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold">{col.n}</span>
                <span className="text-[10px] text-muted">{col.r}</span>
              </div>
              <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div className={`h-full rounded-full ${col.p > 85 ? "bg-warn" : "bg-ok"}`} style={{ width: `${col.p}%` }} />
              </div>
              <div className="space-y-1.5">
                {col.c.map((t) => (
                  <div key={t} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-[11px] leading-snug shadow-card">{t}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="bg-bg">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
            <a href="#how" className="hover:text-fg">How it works</a>
            <a href="#features" className="hover:text-fg">Features</a>
            <a href="#roles" className="hover:text-fg">Roles & access</a>
            <a href="#privacy" className="hover:text-fg">Privacy</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className="hidden h-9 items-center rounded-lg px-3 text-sm font-medium text-muted hover:text-fg sm:inline-flex">Sign in</Link>
            <Link href="/signup" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-hover">Get started</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div className="fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted shadow-card">
              <ShieldCheck size={14} className="text-ok" /> Runs on an AI model you control
            </span>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              From requirements to a <span className="bg-gradient-to-r from-primary to-violet-500 bg-clip-text text-transparent">fair plan</span>, in minutes.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Taskloom reads your product requirements, breaks them into tasks, shares the work fairly across the people you choose, and creates the Jira tickets once you approve.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-[15px] font-medium text-primary-fg shadow-pop transition-colors hover:bg-primary-hover">
                Create your workspace <ArrowRight size={17} />
              </Link>
              <a href="#how" className="inline-flex h-12 items-center rounded-xl border border-line bg-surface px-6 text-[15px] font-medium hover:bg-surface-2">See how it works</a>
            </div>
            <p className="mt-4 text-sm text-muted">Nothing reaches Jira until a person approves it.</p>
          </div>
          <BoardMock />
        </section>

        {/* How it works */}
        <section id="how" className="border-y border-line bg-surface/60 py-20">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-3xl font-semibold tracking-tight">Four steps, one screen at a time</h2>
            <p className="mt-2 max-w-2xl text-muted">The tedious part of planning is done for you. The decisions stay with you.</p>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <div key={s.title} className="relative rounded-2xl border border-line bg-surface p-5 shadow-card">
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary"><s.icon size={20} /></div>
                  <span className="absolute right-5 top-5 text-3xl font-semibold text-line">{i + 1}</span>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight">Built around how leads really plan</h2>
          <div className="mt-10 grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary"><f.icon size={20} /></div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="border-y border-line bg-surface/60 py-20">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-3xl font-semibold tracking-tight">The right access for everyone</h2>
            <p className="mt-2 max-w-2xl text-muted">Each company gets its own private workspace. Inside it, four roles keep people to what they need.</p>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {ROLES.map((r) => (
                <div key={r.name} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
                  <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${r.tone}`}>{r.name}</span>
                  <p className="mt-3 text-sm leading-relaxed text-muted">{r.text}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 flex items-center gap-2 text-sm text-muted"><KeyRound size={15} /> A separate platform administrator manages workspaces for the whole service.</p>
          </div>
        </section>

        {/* Privacy */}
        <section id="privacy" className="mx-auto max-w-6xl px-5 py-20">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">Your requirements are confidential. We treat them that way.</h2>
              <p className="mt-3 leading-relaxed text-muted">Product documents often hold plans you can't share. Taskloom is designed so they don't have to leave your hands.</p>
            </div>
            <ul className="space-y-3">
              {["The AI runs on your own computer or server, not on an outside cloud service.", "Jira access keys are stored encrypted and never shown again after saving.", "Every company's data is kept strictly separate from every other's.", "A record shows who changed what, and when."].map((t) => (
                <li key={t} className="flex gap-3 rounded-xl border border-line bg-surface p-4 text-sm shadow-card">
                  <ShieldCheck size={18} className="mt-0.5 shrink-0 text-ok" />{t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA */}
        <section className="px-5 pb-20">
          <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-violet-600 px-8 py-14 text-center text-white shadow-pop">
            <h2 className="text-3xl font-semibold tracking-tight">Plan your next project in minutes</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/80">Create a workspace, add your people, drop in a requirements document, and see the plan.</p>
            <Link href="/signup" className="mt-7 inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-[15px] font-medium text-primary hover:bg-white/90">
              Create your workspace <ArrowRight size={17} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 text-sm text-muted">
          <Logo size={24} />
          <span>Taskloom, a Design Project (Minor) at UGDX School of Technology.</span>
        </div>
      </footer>
    </div>
  );
}
