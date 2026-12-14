import { Suspense } from "react";
import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { DashboardShell } from "@/components/dashboard/shell";
import { DashNav, DashNavView, type DashNavProps } from "@/components/dashboard/dash-nav";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { GROWTH_AGENTS } from "@/modules/growth/agents";
import { isOwner } from "./access";

const NAV: DashNavProps = {
  label: "AI agents menu",
  action: { href: "/agents/queue", label: "Approval queue" },
  items: [
    { key: "home", href: "/agents", label: "Command center", icon: "overview", exact: true },
    { key: "queue", href: "/agents/queue", label: "Approval queue", icon: "check" },
    { key: "outreach", href: "/agents/outreach", label: "Outreach list", icon: "emails" },
    ...GROWTH_AGENTS.map((a) => ({ key: a.key, href: `/agents/${a.key}`, label: a.name, icon: "sparkle" as const, section: "Your team" })),
    { key: "all", href: "/admin/ai", label: "All AI agents", icon: "wrench", section: "Settings" },
    { key: "admin", href: "/admin", label: "Staff area", icon: "team", section: "Settings" },
  ],
};

async function Side() {
  const user = await getCurrentUser();
  if (!user || !(await isOwner(user.id))) return null;
  const badges: Record<string, number> = {};
  if (!serviceKeyProblem()) {
    const { data } = await createSupabaseAdminClient().from("growth_drafts").select("agent_key").eq("status", "draft").limit(1000);
    for (const r of (data ?? []) as { agent_key: string }[]) { badges[r.agent_key] = (badges[r.agent_key] ?? 0) + 1; badges.queue = (badges.queue ?? 0) + 1; }
  }
  const props: DashNavProps = { ...NAV, badges: { "": badges }, contexts: [{ id: "", name: "AI Growth Team", sub: "Drafts wait for your approval" }] };
  return (
    <Suspense fallback={<DashNavView {...props} path="" current={null} />}>
      <DashNav {...props} />
    </Suspense>
  );
}

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardShell side={<Suspense fallback={<div className="h-14 lg:h-80" />}><Side /></Suspense>} notice={<Suspense fallback={null}><SchemaBanner /></Suspense>}>
      {children}
    </DashboardShell>
  );
}
