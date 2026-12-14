import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { aiProviderOn } from "@/modules/ai/runner";
import { GROWTH_AGENTS } from "@/modules/growth/agents";
import type { Metrics } from "@/modules/growth/templates";
import { SetupProblem } from "../admin/setup-problem";
import { requireOwner } from "./access";
import { configureAgentAction, pauseTeamAction, runAgentAction, runTeamAction, startTeamAction } from "./actions";
import { AgentAvatar, DRAFT_COLUMNS, DraftCard, Notice, timeAgo, type Draft } from "./bits";

export const metadata = { title: "AI agents", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
interface AgentRow { key: string; enabled: boolean; auto_daily: boolean; autonomy_level: number; daily_run_limit: number }
interface RunRow { agent_key: string; status: string; model: string | null; created_at: string; note: string | null }

/** Outside render so the page stays pure. */
function nowMs() { return Date.now(); }
const cad = (c: number) => `$${Math.round(c / 100).toLocaleString("en-CA")}`;

function Kpi({ label, value, sub, tone = "text-ink" }: { label: string; value: string | number; sub?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-4">
      <span className="text-sm text-zinc-600">{label}</span>
      <span className={`text-3xl font-bold tabular-nums ${tone}`}>{value}</span>
      {sub ? <span className="text-xs text-zinc-500">{sub}</span> : null}
    </div>
  );
}

async function CommandCenter({ searchParams }: { searchParams: SP }) {
  const user = await requireOwner("/agents");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice } = await searchParams;
  const db = createSupabaseAdminClient();
  const keys = GROWTH_AGENTS.map((a) => a.key);
  const [metricsRes, agentsRes, draftsRes, runsRes, planRes, prospectsRes, pagesRes, ordersRes] = await Promise.all([
    db.rpc("growth_metrics", { p_staff: user.id, p_days: 7 }),
    db.from("ai_agents").select("key, enabled, auto_daily, autonomy_level, daily_run_limit").in("key", keys),
    db.from("growth_drafts").select(DRAFT_COLUMNS).eq("status", "draft").order("created_at", { ascending: false }).limit(200),
    db.from("ai_runs").select("agent_key, status, model, created_at, note").in("agent_key", keys).order("created_at", { ascending: false }).limit(40),
    db.from("growth_drafts").select(DRAFT_COLUMNS).eq("kind", "plan").order("created_at", { ascending: false }).limit(1),
    db.from("outreach_prospects").select("status").limit(2000),
    db.from("site_pages").select("id", { count: "exact", head: true }),
    db.from("orders").select("id", { count: "exact", head: true }).in("status", ["confirmed", "completed"]).eq("is_demo", false).eq("is_sandbox", false),
  ]);
  if (metricsRes.error) {
    return <SetupProblem detail={`The growth tables aren't in the database yet (migration 0073). ${metricsRes.error.message}`} />;
  }
  const m = metricsRes.data as Metrics;
  const agents = new Map(((agentsRes.data ?? []) as AgentRow[]).map((a) => [a.key, a]));
  const drafts = (draftsRes.data ?? []) as Draft[];
  const runs = (runsRes.data ?? []) as RunRow[];
  const plan = ((planRes.data ?? []) as Draft[])[0] ?? null;
  const prospects = (prospectsRes.data ?? []) as { status: string }[];
  const contacted = prospects.filter((p) => ["contacted", "replied", "onboarded"].includes(p.status)).length;
  const pending = new Map<string, number>();
  for (const d of drafts) pending.set(d.agent_key, (pending.get(d.agent_key) ?? 0) + 1);
  const lastRun = new Map<string, RunRow>();
  for (const r of runs) if (!lastRun.has(r.agent_key)) lastRun.set(r.agent_key, r);
  const onCount = [...agents.values()].filter((a) => a.enabled).length;
  const now = nowMs();
  const ai = aiProviderOn();

  const playbook = [
    { done: m.listings >= 50, label: "50 live listings", now: `${m.listings} live`, href: "/agents/growth" },
    { done: m.stores_payouts >= 10, label: "10 stores that can be paid", now: `${m.stores_payouts} of ${m.stores}`, href: "/agents/seller_coach" },
    { done: m.towns.length >= 3, label: "Stores in 3 towns", now: `${m.towns.length} town${m.towns.length === 1 ? "" : "s"}`, href: "/agents/content_seo" },
    { done: contacted >= 25, label: "25 businesses and groups invited", now: `${contacted} invited, ${prospects.length} on the list`, href: "/agents/outreach" },
    { done: (pagesRes.count ?? 0) >= 6, label: "6 town and category pages for search", now: `${pagesRes.count ?? 0} in Site content`, href: "/agents/content_seo" },
    { done: m.visits >= 200, label: "200 visits a week from shared links", now: `${m.visits} this week`, href: "/agents/social" },
    { done: m.requests_unanswered === 0, label: "Every request answered", now: `${m.requests_unanswered} waiting`, href: "/agents/matchmaker" },
    { done: (ordersRes.count ?? 0) >= 10, label: "First 10 paid orders", now: `${ordersRes.count ?? 0} so far`, href: "/agents/community" },
  ];
  const progress = playbook.filter((p) => p.done).length;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-5 overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-2">
            <p className="text-sm font-semibold uppercase tracking-wider text-white/70">AI Growth Team</p>
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">Your marketing, outreach and seller success, working every day</h1>
            <p className="text-[17px] text-white/80">Eight agents read the real marketplace numbers and prepare posts, pages, invitations, store tips and plans. Nothing goes out until you approve it, and you send or post it from your own accounts.</p>
          </div>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${ai ? "bg-kelp text-white" : "bg-white/15 text-white"}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${ai ? "bg-white" : "bg-amber-300"}`} />
            {ai ? "AI writing on" : "Built-in writers (no AI key)"}
          </span>
        </div>
        <div className="flex flex-wrap gap-3">
          {onCount === 0 ? (
            <form action={startTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl bg-white px-6 font-semibold text-ink hover:bg-zinc-100">Switch on the whole team</button>
            </form>
          ) : (
            <form action={runTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl bg-white px-6 font-semibold text-ink hover:bg-zinc-100">Run the team now</button>
            </form>
          )}
          <Link href="/agents/queue" className="press inline-flex h-12 items-center gap-2 rounded-xl border-2 border-white/60 px-5 font-semibold hover:border-white">
            Approval queue{drafts.length ? <span className="rounded-full bg-white px-2 text-sm text-ink">{drafts.length}</span> : null}
          </Link>
          {onCount > 0 ? (
            <form action={pauseTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl px-4 font-semibold text-white/80 hover:bg-white/10 hover:text-white">Pause everything</button>
            </form>
          ) : null}
        </div>
        <p className="text-sm text-white/60">
          {onCount} of {GROWTH_AGENTS.length} agents on. Scheduled agents run once a day with the daily jobs and stop when 20 drafts are waiting.
          {ai ? " Each AI run uses your Anthropic API credits; the daily limit on each agent caps it." : " Add ANTHROPIC_MODE and ANTHROPIC_API_KEY to have the AI write; until then the built-in writers use the same real data."}
        </p>
      </header>

      <Notice notice={notice} />

      <section aria-labelledby="kpis" className="flex flex-col gap-3">
        <h2 id="kpis" className="text-lg font-semibold">Last 7 days</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label="New members" value={m.members_new} sub={`${m.members} in all`} />
          <Kpi label="New stores" value={m.stores_new} sub={`${m.stores} active, ${m.stores_payouts} can be paid`} />
          <Kpi label="Live listings" value={m.listings} sub={`+${m.listings_new} · ${m.rent_offers} rent · ${m.sale_offers} sale · ${m.free_offers} free`} tone="text-rent" />
          <Kpi label="Open requests" value={m.requests_open} sub={`${m.requests_unanswered} unanswered`} tone="text-want" />
          <Kpi label="Visits from shares" value={m.visits} sub={m.top_channels[0] ? `Top: ${m.top_channels[0].channel}` : "No shared-link visits yet"} />
          <Kpi label="Paid orders" value={m.orders} sub={`${cad(m.gmv_cents)} in sales`} tone="text-kelp" />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="plan" className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="plan" className="flex items-center gap-3 text-lg font-semibold"><AgentAvatar agentKey="orchestrator" size="sm" />Today&apos;s plan</h2>
            {agents.get("orchestrator")?.enabled ? (
              <form action={runAgentAction}>
                <input type="hidden" name="key" value="orchestrator" /><input type="hidden" name="back" value="/agents" />
                <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3.5 text-sm font-semibold hover:border-ink">Write a new plan</button>
              </form>
            ) : null}
          </div>
          {plan ? (
            <>
              <p className="text-sm text-zinc-500">From the Growth Director, {timeAgo(plan.created_at, now)}</p>
              <pre className="whitespace-pre-wrap rounded-xl bg-fog p-4 font-sans text-[15px] leading-relaxed text-zinc-800">{plan.body}</pre>
            </>
          ) : (
            <p className="text-zinc-600">No plan yet. Switch on the team, or open the <Link href="/agents/orchestrator" className="font-semibold text-rent underline">Growth Director</Link> and run it.</p>
          )}
        </section>

        <section aria-labelledby="playbook" className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="playbook" className="text-lg font-semibold">Launch playbook</h2>
            <span className="text-sm font-semibold text-zinc-600">{progress} of {playbook.length}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-fog" role="progressbar" aria-valuemin={0} aria-valuemax={playbook.length} aria-valuenow={progress} aria-label="Launch playbook progress">
            <div className="h-full rounded-full bg-kelp" style={{ width: `${(progress / playbook.length) * 100}%` }} />
          </div>
          <ul className="flex flex-col divide-y divide-line">
            {playbook.map((p) => (
              <li key={p.label}>
                <Link href={p.href} className="flex items-center gap-3 py-2.5 hover:bg-fog">
                  <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full ${p.done ? "bg-kelp text-white" : "border-2 border-line-strong"}`}>
                    {p.done ? <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg> : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`text-[15px] font-medium ${p.done ? "text-zinc-500 line-through" : "text-ink"}`}>{p.label}</span>
                    <span className="text-xs text-zinc-500">{p.now}</span>
                  </span>
                  <span className="sr-only">{p.done ? "done" : "to do"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="team" className="flex flex-col gap-3">
        <h2 id="team" className="text-lg font-semibold">Your team</h2>
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {GROWTH_AGENTS.map((a) => {
            const row = agents.get(a.key);
            const last = lastRun.get(a.key);
            const n = pending.get(a.key) ?? 0;
            return (
              <li key={a.key} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
                <div className="flex items-start gap-3">
                  <AgentAvatar agentKey={a.key} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link href={`/agents/${a.key}`} className="font-semibold text-ink hover:underline">{a.name}</Link>
                    <span className="text-sm text-zinc-600">{a.role}</span>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${row?.enabled ? "bg-kelp/10 text-kelp" : "bg-fog text-zinc-600"}`}>
                    {row?.enabled ? (row.auto_daily ? "On · daily" : "On") : "Off"}
                  </span>
                </div>
                <p className="line-clamp-3 text-sm text-zinc-700">{a.mission}</p>
                <p className="mt-auto text-xs text-zinc-500">
                  {n ? <><span className="font-semibold text-ink">{n} waiting</span> · </> : null}
                  {last ? `Last run ${timeAgo(last.created_at, now)}${last.model === "template" ? " (built-in)" : ""}` : "Never run"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {row?.enabled ? (
                    <form action={runAgentAction}>
                      <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value="/agents" />
                      <button className="press inline-flex h-10 items-center rounded-lg bg-ink px-3.5 text-sm font-semibold text-white hover:bg-zinc-800">Run now</button>
                    </form>
                  ) : (
                    <form action={configureAgentAction}>
                      <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value="/agents" />
                      <input type="hidden" name="enabled" value="on" /><input type="hidden" name="auto" value="on" />
                      <input type="hidden" name="autonomy" value="1" /><input type="hidden" name="limit" value={row?.daily_run_limit ?? 20} />
                      <button className="press inline-flex h-10 items-center rounded-lg bg-ink px-3.5 text-sm font-semibold text-white hover:bg-zinc-800">Switch on</button>
                    </form>
                  )}
                  <Link href={`/agents/${a.key}`} className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3.5 text-sm font-semibold hover:border-ink">Open</Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="waiting" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="waiting" className="text-lg font-semibold">Waiting for you</h2>
          {drafts.length > 4 ? <Link href="/agents/queue" className="text-sm font-semibold text-rent hover:underline">See all {drafts.length}</Link> : null}
        </div>
        {drafts.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {drafts.filter((d) => d.kind !== "plan").slice(0, 4).map((d) => <DraftCard key={d.id} d={d} back="/agents" now={now} />)}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">Nothing waiting. Run the team to get fresh drafts.</p>
        )}
      </section>

      <section aria-labelledby="activity" className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 id="activity" className="text-lg font-semibold">Recent activity</h2>
        {runs.length ? (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {runs.slice(0, 10).map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                <AgentAvatar agentKey={r.agent_key} size="sm" />
                <span className="font-medium text-ink">{GROWTH_AGENTS.find((a) => a.key === r.agent_key)?.name}</span>
                <span className="text-zinc-600">{r.status === "ok" ? (r.model === "template" ? "built-in writer" : "AI") : r.status}{r.note ? ` · ${r.note}` : ""}</span>
                <span className="ml-auto text-zinc-500">{timeAgo(r.created_at, now)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-zinc-600">No runs yet.</p>}
      </section>
    </div>
  );
}

export default function AgentsPage(props: { searchParams: SP }) {
  return (
    <main className="w-full">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><CommandCenter {...props} /></Suspense>
    </main>
  );
}
