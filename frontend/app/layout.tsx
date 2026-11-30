import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRD Task Planner",
  description: "Smart PRD-Based Task Planning and Allocation System",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
