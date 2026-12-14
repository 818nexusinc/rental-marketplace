import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { GROWTH_AGENTS, KIND_LABEL, type DraftKind } from "@/modules/growth/agents";
import { SetupProblem } from "../../admin/setup-problem";
import { requireOwner } from "../access";
import { DRAFT_COLUMNS, DraftCard, Notice, type Draft } from "../bits";

export const metadata = { title: "Approval queue", robots: { index: false } };

type SP = Promise<{ notice?: string; agent?: string; kind?: string }>;
function nowMs() { return Date.now(); }

async function Queue({ searchParams }: { searchParams: SP }) {
  await requireOwner("/agents/queue");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice, agent, kind } = await searchParams;
  const db = createSupabaseAdminClient();
  let q = db.from("growth_drafts").select(DRAFT_COLUMNS).in("status", ["draft", "approved"]).order("created_at", { ascending: false }).limit(120);
  if (agent && GROWTH_AGENTS.some((a) => a.key === agent)) q = q.eq("agent_key", agent);
  if (kind && kind in KIND_LABEL) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) return <SetupProblem detail={`The growth tables aren't in the database yet (migration 0073). ${error.message}`} />;
  const drafts = (data ?? []) as Draft[];
  const now = nowMs();
  const params = new URLSearchParams();
  if (agent) params.set("agent", agent);
  if (kind) params.set("kind", kind);
  const back = `/agents/queue${params.size ? `?${params}` : ""}`;
  const chip = (active: boolean) => `inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-sm font-semibold ${active ? "border-ink bg-ink text-white" : "border-line-strong bg-white hover:border-ink"}`;
  const href = (k: "agent" | "kind", v?: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    return `/agents/queue${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm"><Link href="/agents" className="text-zinc-600 hover:text-ink hover:underline">AI Growth Team</Link></p>
        <h1 className="text-3xl font-bold tracking-tight">Approval queue</h1>
        <p className="max-w-3xl text-zinc-600">Everything your agents prepared. Approve and use it, edit it first, or dismiss it. Nothing reaches a customer, a store or a social network until you act.</p>
      </header>
      <Notice notice={notice} />
      <div className="flex flex-col gap-2">
        <div className="no-scrollbar flex gap-2 overflow-x-auto" aria-label="Filter by agent">
          <Link href={href("agent")} className={chip(!agent)}>All agents</Link>
          {GROWTH_AGENTS.map((a) => <Link key={a.key} href={href("agent", a.key)} className={chip(agent === a.key)}>{a.name}</Link>)}
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto" aria-label="Filter by type">
          <Link href={href("kind")} className={chip(!kind)}>All types</Link>
          {(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => <Link key={k} href={href("kind", k)} className={chip(kind === k)}>{KIND_LABEL[k]}</Link>)}
        </div>
      </div>
      {drafts.length ? (
        <div className="grid gap-4 2xl:grid-cols-2">{drafts.map((d) => <DraftCard key={d.id} d={d} back={back} now={now} />)}</div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-center text-zinc-600">All clear. <Link href="/agents" className="font-semibold text-rent underline">Run the team</Link> for fresh drafts.</p>
      )}
    </div>
  );
}

export default function Page(props: { searchParams: SP }) {
  return <main className="w-full"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Queue {...props} /></Suspense></main>;
}
