import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { aiProviderOn } from "@/modules/ai/runner";
import { agentText, growthAgent, kindLabel, KIND_LABEL } from "@/modules/growth/agents";
import { staffT } from "@/lib/staff-lang";
import { SetupProblem } from "../../admin/setup-problem";
import { requireOwner } from "../access";
import { configureAgentAction, runAgentAction } from "../actions";
import { AgentAvatar, DRAFT_COLUMNS, DraftCard, Notice, timeAgo, type Draft } from "../bits";

export const metadata = { title: "AI agent", robots: { index: false } };

type Params = Promise<{ key: string }>;
type SP = Promise<{ notice?: string; show?: string }>;
function nowMs() { return Date.now(); }
const LEVELS: [string, string][] = [["Observe only", "Observer seulement"], ["Suggest drafts for approval", "Suggérer des brouillons à approuver"], ["Prepare drafts for approval", "Préparer des brouillons à approuver"]];

async function AgentPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { key } = await params;
  const a = growthAgent(key);
  if (!a) notFound();
  await requireOwner(`/agents/${key}`);
  const { fr, t } = await staffT();
  const at = agentText(a, fr);
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice, show } = await searchParams;
  const history = show === "history";
  const db = createSupabaseAdminClient();
  const since = new Date(nowMs() - 864e5).toISOString();
  const [rowRes, draftsRes, runsRes, statsRes, planRes, mateRes] = await Promise.all([
    db.from("ai_agents").select("enabled, auto_daily, autonomy_level, max_autonomy, daily_run_limit").eq("key", key).maybeSingle(),
    history
      ? db.from("growth_drafts").select(DRAFT_COLUMNS).eq("agent_key", key).in("status", ["published", "done", "dismissed"]).order("created_at", { ascending: false }).limit(40)
      : db.from("growth_drafts").select(DRAFT_COLUMNS).eq("agent_key", key).in("status", ["draft", "approved"]).order("created_at", { ascending: false }).limit(60),
    db.from("ai_runs").select("status, model, created_at, note").eq("agent_key", key).order("created_at", { ascending: false }).limit(8),
    db.from("growth_drafts").select("status").eq("agent_key", key).limit(5000),
    db.from("growth_drafts").select("meta, created_at").eq("kind", "plan").order("created_at", { ascending: false }).limit(1),
    db.from("growth_drafts").select("agent_key, kind, title, status, created_at").neq("agent_key", key).in("status", ["approved", "published", "done"]).order("decided_at", { ascending: false }).limit(5),
  ]);
  const plan = ((planRes.data ?? []) as { meta: { assignments?: Record<string, string> }; created_at: string }[])[0];
  const job = plan?.meta?.assignments?.[key] ?? null;
  const mates = (mateRes.data ?? []) as { agent_key: string; kind: keyof typeof KIND_LABEL; title: string; status: string; created_at: string }[];
  const row = rowRes.data as { enabled: boolean; auto_daily: boolean; autonomy_level: number; max_autonomy: number; daily_run_limit: number } | null;
  if (!row) return <SetupProblem detail={t("This agent isn't in the database yet (migration 0073).", "Cet agent n'est pas encore dans la base de données (migration 0073).")} />;
  const drafts = (draftsRes.data ?? []) as Draft[];
  const runs = (runsRes.data ?? []) as { status: string; model: string | null; created_at: string; note: string | null }[];
  const all = (statsRes.data ?? []) as { status: string }[];
  const used = all.filter((d) => d.status === "published" || d.status === "done").length;
  const today = runs.filter((r) => r.created_at >= since).length;
  const now = nowMs();
  const back = `/agents/${key}`;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm"><Link href="/agents" className="text-zinc-600 hover:text-ink hover:underline">{t("AI Growth Team", "Équipe de croissance IA")}</Link></p>
      <header className="flex flex-col gap-5 rounded-3xl border border-line bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start gap-4">
          <AgentAvatar agentKey={a.key} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight">{at.name}</h1>
            <p className="text-zinc-600">{at.role} · {at.cadence}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${row.enabled ? "bg-kelp/10 text-kelp" : "bg-fog text-zinc-600"}`}>{row.enabled ? (row.auto_daily ? t("On · runs daily", "Actif · chaque jour") : t("On · runs when you ask", "Actif · sur demande")) : t("Off", "Inactif")}</span>
        </div>
        <p className="max-w-3xl text-lg leading-relaxed text-zinc-800">{at.mission}</p>
        <dl className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">{t("Waiting for you", "En attente de vous")}</dt><dd className="text-2xl font-bold">{history ? "–" : drafts.filter((d) => d.status === "draft").length}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">{t("Used so far", "Utilisés jusqu'ici")}</dt><dd className="text-2xl font-bold">{used}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">{t("Runs today", "Exécutions aujourd'hui")}</dt><dd className="text-2xl font-bold">{today} / {row.daily_run_limit}</dd></div>
          <div className="rounded-xl bg-fog p-3"><dt className="text-xs text-zinc-600">{t("Writer", "Rédacteur")}</dt><dd className="text-lg font-bold">{aiProviderOn() ? t("AI", "IA") : t("Built-in", "Intégré")}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-3">
          {row.enabled ? (
            <form action={runAgentAction}>
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-6 font-semibold text-white hover:bg-zinc-800">{t("Run now", "Lancer")}</button>
            </form>
          ) : (
            <form action={configureAgentAction}>
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <input type="hidden" name="enabled" value="on" /><input type="hidden" name="auto" value="on" />
              <input type="hidden" name="autonomy" value="1" /><input type="hidden" name="limit" value={row.daily_run_limit} />
              <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-6 font-semibold text-white hover:bg-zinc-800">{t("Switch on (daily)", "Activer (chaque jour)")}</button>
            </form>
          )}
        </div>
      </header>

      <Notice notice={notice} fr={fr} />

      <section aria-labelledby="job" className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
          <h2 id="job" className="flex items-center gap-2 font-semibold"><AgentAvatar agentKey="orchestrator" size="sm" />{t("Today's job from the Growth Director", "Tâche du jour du Directeur de la croissance")}</h2>
          <p className="text-[15px] text-ink">{job ?? t("No plan yet. Run the team (or the Growth Director) and this agent gets its job for the day.", "Pas encore de plan. Faites travailler l'équipe (ou le Directeur de la croissance) et cet agent recevra sa tâche du jour.")}</p>
          {plan ? <p className="text-xs text-zinc-500">{t("From the plan written", "Selon le plan rédigé")} {timeAgo(plan.created_at, now, fr)}</p> : null}
        </div>
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
          <h2 className="font-semibold">{t("What teammates just did", "Ce que l'équipe vient de faire")}</h2>
          {mates.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {mates.map((m, i) => (
                <li key={i} className="flex items-center gap-2"><AgentAvatar agentKey={m.agent_key} size="sm" /><span className="min-w-0 flex-1 truncate">{kindLabel(m.kind, fr)} : {m.title}</span><span className="text-xs text-zinc-500">{m.status}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-zinc-600">{t("Nothing approved yet. As you approve work, each agent builds on it.", "Rien d'approuvé pour l'instant. À mesure que vous approuvez, chaque agent s'en sert.")}</p>}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="drafts" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="drafts" className="text-lg font-semibold">{history ? t("Used and dismissed", "Utilisés et écartés") : t("Drafts", "Brouillons")}</h2>
            <nav aria-label={t("Drafts view", "Affichage des brouillons")} className="flex gap-1 rounded-lg bg-white p-1 text-sm font-semibold">
              <Link href={back} aria-current={!history ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${!history ? "bg-ink text-white" : "hover:bg-fog"}`}>{t("Open", "Ouverts")}</Link>
              <Link href={`${back}?show=history`} aria-current={history ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${history ? "bg-ink text-white" : "hover:bg-fog"}`}>{t("History", "Historique")}</Link>
            </nav>
          </div>
          {drafts.length ? drafts.map((d) => <DraftCard key={d.id} d={d} back={back} now={now} showAgent={false} fr={fr} />) : (
            <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">
              {history ? t("Nothing here yet.", "Rien ici pour l'instant.") : row.enabled ? t("No drafts waiting. Press Run now for fresh ones.", "Aucun brouillon en attente. Appuyez sur Lancer pour en obtenir.") : t("Switch this agent on to get drafts.", "Activez cet agent pour recevoir des brouillons.")}
            </p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("What it reads", "Ce qu'il lit")}</h2>
            <ul className="list-disc pl-5 text-sm text-zinc-700">{at.reads.map((x) => <li key={x}>{x}</li>)}</ul>
            <h2 className="mt-2 font-semibold">{t("What it prepares", "Ce qu'il prépare")}</h2>
            <ul className="list-disc pl-5 text-sm text-zinc-700">{at.makes.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="text-xs text-zinc-500">{t("Draft types", "Types de brouillons")} : {a.kinds.map((k) => kindLabel(k, fr)).join(", ")}</p>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("Rules it follows", "Règles qu'il suit")}</h2>
            <ul className="flex flex-col gap-2 text-sm text-zinc-700">
              {at.guardrails.map((g) => (
                <li key={g} className="flex gap-2"><svg viewBox="0 0 20 20" className="mt-0.5 size-4 shrink-0 text-kelp" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>{g}</li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("Settings", "Réglages")}</h2>
            <form action={configureAgentAction} className="flex flex-col gap-3 text-sm">
              <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value={back} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={row.enabled} className="size-4" /> {t("Switched on", "Activé")}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="auto" defaultChecked={row.auto_daily} className="size-4" /> {t("Run once a day by itself", "Rouler seul une fois par jour")}</label>
              <label className="flex flex-col gap-1 font-medium">{t("How far it goes", "Jusqu'où il va")}
                <select name="autonomy" defaultValue={row.autonomy_level} className="h-11 rounded-lg border border-line-strong bg-white px-3">
                  {LEVELS.slice(0, row.max_autonomy + 1).map((l, i) => <option key={i} value={i}>{l[fr ? 1 : 0]}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-medium">{t("Runs a day, at most", "Exécutions par jour, au maximum")}
                <input name="limit" type="number" min={0} max={200} defaultValue={row.daily_run_limit} className="h-11 rounded-lg border border-line-strong bg-white px-3" />
              </label>
              <button type="submit" className="press inline-flex h-10 w-fit items-center rounded-lg border border-line-strong px-4 font-semibold hover:border-ink">{t("Save settings", "Enregistrer les réglages")}</button>
              <p className="text-xs text-zinc-500">{t("Even at the top level it only prepares drafts. Sending, posting and publishing are always yours.", "Même au niveau le plus élevé, il ne fait que préparer des brouillons. L'envoi et la publication restent toujours entre vos mains.")}</p>
            </form>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("Recent runs", "Exécutions récentes")}</h2>
            {runs.length ? (
              <ul className="flex flex-col gap-1.5 text-sm text-zinc-700">
                {runs.map((r, i) => <li key={i} className="flex justify-between gap-2"><span>{r.status === "ok" ? (r.model === "template" ? t("Built-in writer", "Rédacteur intégré") : t("AI", "IA")) : r.status}</span><span className="text-zinc-500">{timeAgo(r.created_at, now, fr)}</span></li>)}
              </ul>
            ) : <p className="text-sm text-zinc-600">{t("Never run.", "Jamais exécuté.")}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function Page(props: { params: Params; searchParams: SP }) {
  return (
    <main className="w-full">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><AgentPage {...props} /></Suspense>
    </main>
  );
}
