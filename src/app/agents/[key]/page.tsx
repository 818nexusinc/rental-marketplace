import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { aiProviderOn } from "@/modules/ai/runner";
import { growthAgent, KIND_LABEL } from "@/modules/growth/agents";
import { SetupProblem } from "../../admin/setup-problem";
import { requireOwner } from "../access";
import { configureAgentAction, runAgentAction } from "../actions";
import { AgentAvatar, DRAFT_COLUMNS, DraftCard, Notice, timeAgo, type Draft } from "../bits";

export const metadata = { title: "AI agent", robots: { index: false } };

type Params = Promise<{ key: string }>;
type SP = Promise<{ notice?: string; show?: string }>;
function nowMs() { return Date.now(); }
const LEVELS = ["Observe only", "Suggest drafts for approval", "Prepare drafts for approval"];

async function AgentPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { key } = await params;
  const a = growthAgent(key);
  if (!a) notFound();
  await requireOwner(`/agents/${key}`);
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice, show } = await searchParams;
  const history = show === "history";
  const db = createSupabaseAdminClient();
  const since = new Date(nowMs() - 864e5).toISOString();
  const [rowRes, draftsRes, runsRes, statsRes] = await Promise.all([
    db.from("ai_agents").select("enabled, auto_daily, autonomy_level, max_autonomy, daily_run_limit").eq("key", key).maybeSingle(),
    history
      ? db.from("growth_drafts").select(DRAFT_COLUMNS).eq("agent_key", key).in("status", ["published", "done", "dismissed"]).order("created_at", { ascending: false }).limit(40)
      : db.from("growth_drafts").select(DRAFT_COLUMNS).eq("agent_key", key).in("status", ["draft", "approved"]).order("created_at", { ascending: false }).limit(60),
    db.from("ai_runs").select("status, model, created_at, note").eq("agent_key", key).order("created_at", { ascending: false }).limit(8),
    db.from("growth_drafts").select("status").eq("agent_key", key).limit(5000),
  ]);
  const row = rowRes.data as { enabled: boolean; auto_daily: boolean; autonomy_level: number; max_autonomy: number; daily_run_limit: number } | null;
  if (!row) return <SetupProblem detail="This agent isn't in the database yet (migration 0073)." />;
  const drafts = (draftsRes.data ?? []) as Draft[];
  const runs = (runsRes.data ?? []) as { status: string; model: string | null; created_at: string; note: string | null }[];
  const all = (statsRes.data ?? []) as { status: string }[];
  const used = all.filter((d) => d.status === "published" || d.status === "done").length;
  const today = runs.filter((r) => r.created_at >= since).length;
  const now = nowMs();
  const back = `/agents/${key}`;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm"><Link href="/agents" className="text-zinc-600 hover:text-ink hover:underline">AI Growth Team</Link></p>
      <header className="flex flex-col gap-5 rounded-3xl border border-line bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start gap-4">
          <AgentAvatar agentKey={a.key} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight">{a.name}</h1>
            <p className="text-zinc-600">{a.role} · {a.cadence}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${row.enabled ? "bg-kelp/10 text-kelp" : "bg-fog text-zinc-600"}`}>{row.enabled ? (row.auto_daily ? "On · runs daily" : "On · runs when you ask") : "Off"}</span>
        </div>
        <p className="max-w-3xl text-lg leading-relaxed text-zinc-800">{a.mission}</p>
        <dl className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">Waiting for you</dt><dd className="text-2xl font-bold">{history ? "–" : drafts.filter((d) => d.status === "draft").length}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">Used so far</dt><dd className="text-2xl font-bold">{used}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">Runs today</dt><dd className="text-2xl font-bold">{today} / {row.daily_run_limit}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">Writer</dt><dd className="text-lg font-bold">{aiProviderOn() ? "AI" : "Built-in"}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-3">
          {row.enabled ? (
            <form action={runAgentAction}>
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-6 font-semibold text-white hover:bg-zinc-800">Run now</button>
            </form>
          ) : (
            <form action={configureAgentAction}>
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <input type="hidden" name="enabled" value="on" /><input type="hidden" name="auto" value="on" />
              <input type="hidden" name="autonomy" value="1" /><input type="hidden" name="limit" value={row.daily_run_limit} />
              <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-6 font-semibold text-white hover:bg-zinc-800">Switch on (daily)</button>
            </form>
          )}
        </div>
      </header>

      <Notice notice={notice} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="drafts" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="drafts" className="text-lg font-semibold">{history ? "Used and dismissed" : "Drafts"}</h2>
            <nav aria-label="Drafts view" className="flex gap-1 rounded-lg bg-white p-1 text-sm font-semibold">
              <Link href={back} aria-current={!history ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${!history ? "bg-ink text-white" : "hover:bg-fog"}`}>Open</Link>
              <Link href={`${back}?show=history`} aria-current={history ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${history ? "bg-ink text-white" : "hover:bg-fog"}`}>History</Link>
            </nav>
          </div>
          {drafts.length ? drafts.map((d) => <DraftCard key={d.id} d={d} back={back} now={now} showAgent={false} />) : (
            <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">
              {history ? "Nothing here yet." : row.enabled ? "No drafts waiting. Press Run now for fresh ones." : "Switch this agent on to get drafts."}
            </p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">What it reads</h2>
            <ul className="list-disc pl-5 text-sm text-zinc-700">{a.reads.map((x) => <li key={x}>{x}</li>)}</ul>
            <h2 className="mt-2 font-semibold">What it prepares</h2>
            <ul className="list-disc pl-5 text-sm text-zinc-700">{a.makes.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="text-xs text-zinc-500">Draft types: {a.kinds.map((k) => KIND_LABEL[k]).join(", ")}</p>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">Rules it follows</h2>
            <ul className="flex flex-col gap-2 text-sm text-zinc-700">
              {a.guardrails.map((g) => (
                <li key={g} className="flex gap-2"><svg viewBox="0 0 20 20" className="mt-0.5 size-4 shrink-0 text-kelp" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>{g}</li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">Settings</h2>
            <form action={configureAgentAction} className="flex flex-col gap-3 text-sm">
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={row.enabled} className="size-4" /> Switched on</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="auto" defaultChecked={row.auto_daily} className="size-4" /> Run once a day by itself</label>
              <label className="flex flex-col gap-1 font-medium">How far it goes
                <select name="autonomy" defaultValue={row.autonomy_level} className="h-11 rounded-lg border border-line-strong bg-white px-3">
                  {LEVELS.slice(0, row.max_autonomy + 1).map((l, i) => <option key={i} value={i}>{l}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-medium">Runs a day, at most
                <input name="limit" type="number" min={0} max={200} defaultValue={row.daily_run_limit} className="h-11 rounded-lg border border-line-strong bg-white px-3" />
              </label>
              <button type="submit" className="press inline-flex h-10 w-fit items-center rounded-lg border border-line-strong px-4 font-semibold hover:border-ink">Save settings</button>
              <p className="text-xs text-zinc-500">Even at the top level it only prepares drafts. Sending, posting and publishing are always yours.</p>
            </form>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">Recent runs</h2>
            {runs.length ? (
              <ul className="flex flex-col gap-1.5 text-sm text-zinc-700">
                {runs.map((r, i) => <li key={i} className="flex justify-between gap-2"><span>{r.status === "ok" ? (r.model === "template" ? "Built-in writer" : "AI") : r.status}</span><span className="text-zinc-500">{timeAgo(r.created_at, now)}</span></li>)}
              </ul>
            ) : <p className="text-sm text-zinc-600">Never run.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function Page(props: { params: Params; searchParams: SP }) {
  return (
    <main className="w-full">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><AgentPage {...props} /></Suspense>
    </main>
  );
}
