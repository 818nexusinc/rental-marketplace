import { Suspense } from "react";
import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { DashboardShell } from "@/components/dashboard/shell";
import { DashNav, DashNavView, type DashNavProps } from "@/components/dashboard/dash-nav";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { agentText, GROWTH_AGENTS } from "@/modules/growth/agents";
import { staffFr } from "@/lib/staff-lang";
import { isOwner } from "./access";

const nav = (fr: boolean): DashNavProps => {
  const t = (en: string, f: string) => (fr ? f : en);
  return {
    label: t("AI agents menu", "Menu des agents IA"),
    action: { href: "/agents/queue", label: t("Approval queue", "File d'approbation") },
    items: [
      { key: "home", href: "/agents", label: t("Command center", "Centre de commande"), icon: "overview", exact: true },
      { key: "queue", href: "/agents/queue", label: t("Approval queue", "File d'approbation"), icon: "check" },
      { key: "outreach", href: "/agents/outreach", label: t("Outreach list", "Liste de démarchage"), icon: "emails" },
      ...GROWTH_AGENTS.map((a) => ({ key: a.key, href: `/agents/${a.key}`, label: agentText(a, fr).name, icon: "sparkle" as const, section: t("Your team", "Votre équipe") })),
      { key: "all", href: "/admin/ai", label: t("All AI agents", "Tous les agents IA"), icon: "wrench", section: t("Settings", "Réglages") },
      { key: "admin", href: "/admin", label: t("Staff area", "Espace du personnel"), icon: "team", section: t("Settings", "Réglages") },
    ],
  };
};

async function Side() {
  const user = await getCurrentUser();
  if (!user || !(await isOwner(user.id))) return null;
  const badges: Record<string, number> = {};
  if (!serviceKeyProblem()) {
    const { data } = await createSupabaseAdminClient().from("growth_drafts").select("agent_key").eq("status", "draft").limit(1000);
    for (const r of (data ?? []) as { agent_key: string }[]) { badges[r.agent_key] = (badges[r.agent_key] ?? 0) + 1; badges.queue = (badges.queue ?? 0) + 1; }
  }
  const fr = await staffFr();
  const props: DashNavProps = { ...nav(fr), badges: { "": badges }, contexts: [{ id: "", name: fr ? "Équipe de croissance IA" : "AI Growth Team", sub: fr ? "Les brouillons attendent votre approbation" : "Drafts wait for your approval" }] };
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
