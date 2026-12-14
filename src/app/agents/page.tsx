import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { aiProviderOn } from "@/modules/ai/runner";
import { agentText, GROWTH_AGENTS } from "@/modules/growth/agents";
import { staffT } from "@/lib/staff-lang";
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
const cad = (c: number, fr = false) => (fr ? `${Math.round(c / 100).toLocaleString("fr-CA")} $` : `$${Math.round(c / 100).toLocaleString("en-CA")}`);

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
  const { fr, t } = await staffT();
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
    return <SetupProblem detail={`${t("The growth tables aren't in the database yet (migration 0073).", "Les tables de croissance ne sont pas encore dans la base de données (migration 0073).")} ${metricsRes.error.message}`} />;
  }
  const m = metricsRes.data as Metrics;
  const agents = new Map(((agentsRes.data ?? []) as AgentRow[]).map((a) => [a.key, a]));
  const drafts = (draftsRes.data ?? []) as Draft[];
  const runs = (runsRes.data ?? []) as RunRow[];
  const plan = ((planRes.data ?? []) as Draft[])[0] ?? null;
  const team = (plan?.meta ?? {}) as { priority?: string; assignments?: Record<string, string> };
  const PRIORITY: Record<string, string> = fr
    ? { supply: "Plus d'annonces", demand: "Répondre à la demande", trust: "Faire payer les boutiques", activation: "Premières commandes", reach: "Joindre plus de gens" }
    : { supply: "More listings", demand: "Answer demand", trust: "Get stores paid", activation: "First orders", reach: "Reach more people" };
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
    { done: m.listings >= 50, label: t("50 live listings", "50 annonces en ligne"), now: t(`${m.listings} live`, `${m.listings} en ligne`), href: "/agents/growth" },
    { done: m.stores_payouts >= 10, label: t("10 stores that can be paid", "10 boutiques qui peuvent être payées"), now: t(`${m.stores_payouts} of ${m.stores}`, `${m.stores_payouts} sur ${m.stores}`), href: "/agents/seller_coach" },
    { done: m.towns.length >= 3, label: t("Stores in 3 towns", "Des boutiques dans 3 villes"), now: t(`${m.towns.length} town${m.towns.length === 1 ? "" : "s"}`, `${m.towns.length} ville${m.towns.length > 1 ? "s" : ""}`), href: "/agents/content_seo" },
    { done: contacted >= 25, label: t("25 businesses and groups invited", "25 entreprises et groupes invités"), now: t(`${contacted} invited, ${prospects.length} on the list`, `${contacted} invités, ${prospects.length} sur la liste`), href: "/agents/outreach" },
    { done: (pagesRes.count ?? 0) >= 6, label: t("6 town and category pages for search", "6 pages de villes et de catégories pour la recherche"), now: t(`${pagesRes.count ?? 0} in Site content`, `${pagesRes.count ?? 0} dans Contenu du site`), href: "/agents/content_seo" },
    { done: m.visits >= 200, label: t("200 visits a week from shared links", "200 visites par semaine par des liens partagés"), now: t(`${m.visits} this week`, `${m.visits} cette semaine`), href: "/agents/social" },
    { done: m.requests_unanswered === 0, label: t("Every request answered", "Chaque demande a une réponse"), now: t(`${m.requests_unanswered} waiting`, `${m.requests_unanswered} en attente`), href: "/agents/matchmaker" },
    { done: (ordersRes.count ?? 0) >= 10, label: t("First 10 paid orders", "10 premières commandes payées"), now: t(`${ordersRes.count ?? 0} so far`, `${ordersRes.count ?? 0} jusqu'ici`), href: "/agents/community" },
  ];
  const progress = playbook.filter((p) => p.done).length;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-5 overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-2">
            <p className="text-sm font-semibold uppercase tracking-wider text-white/70">{t("AI Growth Team", "Équipe de croissance IA")}</p>
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t("Your marketing, outreach and seller success, working every day", "Votre marketing, votre démarchage et le succès de vos vendeurs, au travail chaque jour")}</h1>
            <p className="text-[17px] text-white/80">{t("Eight agents read the real marketplace numbers and prepare posts, pages, invitations, store tips and plans. Nothing goes out until you approve it, and you send or post it from your own accounts.", "Huit agents lisent les vrais chiffres du marché et préparent des publications, des pages, des invitations, des conseils aux boutiques et des plans. Rien ne part sans votre approbation, et c'est vous qui envoyez ou publiez de vos propres comptes.")}</p>
          </div>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${ai ? "bg-kelp text-white" : "bg-white/15 text-white"}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${ai ? "bg-white" : "bg-amber-300"}`} />
            {ai ? t("AI writing on", "Rédaction IA activée") : t("Built-in writers (no AI key)", "Rédacteurs intégrés (pas de clé IA)")}
          </span>
        </div>
        <div className="flex flex-wrap gap-3">
          {onCount === 0 ? (
            <form action={startTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl bg-white px-6 font-semibold text-ink hover:bg-zinc-100">{t("Switch on the whole team", "Activer toute l'équipe")}</button>
            </form>
          ) : (
            <form action={runTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl bg-white px-6 font-semibold text-ink hover:bg-zinc-100">{t("Run the team now", "Faire travailler l'équipe maintenant")}</button>
            </form>
          )}
          <Link href="/agents/queue" className="press inline-flex h-12 items-center gap-2 rounded-xl border-2 border-white/60 px-5 font-semibold hover:border-white">
            {t("Approval queue", "File d'approbation")}{drafts.length ? <span className="rounded-full bg-white px-2 text-sm text-ink">{drafts.length}</span> : null}
          </Link>
          {onCount > 0 ? (
            <form action={pauseTeamAction}>
              <input type="hidden" name="back" value="/agents" />
              <button className="press inline-flex h-12 items-center rounded-xl px-4 font-semibold text-white/80 hover:bg-white/10 hover:text-white">{t("Pause everything", "Tout mettre en pause")}</button>
            </form>
          ) : null}
        </div>
        <p className="text-sm text-white/60">
          {t(`${onCount} of ${GROWTH_AGENTS.length} agents on. Scheduled agents run once a day with the daily jobs and stop when 20 drafts are waiting.`, `${onCount} agents sur ${GROWTH_AGENTS.length} activés. Les agents planifiés roulent une fois par jour avec les tâches quotidiennes et s'arrêtent quand 20 brouillons attendent.`)}
          {ai ? t(" Each AI run uses your Anthropic API credits; the daily limit on each agent caps it.", " Chaque exécution IA utilise vos crédits d'API Anthropic; la limite quotidienne de chaque agent la plafonne.") : t(" Add ANTHROPIC_MODE and ANTHROPIC_API_KEY to have the AI write; until then the built-in writers use the same real data.", " Ajoutez ANTHROPIC_MODE et ANTHROPIC_API_KEY pour que l'IA rédige; d'ici là, les rédacteurs intégrés utilisent les mêmes vraies données.")}
        </p>
      </header>

      <Notice notice={notice} fr={fr} />

      <section aria-labelledby="kpis" className="flex flex-col gap-3">
        <h2 id="kpis" className="text-lg font-semibold">{t("Last 7 days", "7 derniers jours")}</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label={t("New members", "Nouveaux membres")} value={m.members_new} sub={t(`${m.members} in all`, `${m.members} au total`)} />
          <Kpi label={t("New stores", "Nouvelles boutiques")} value={m.stores_new} sub={t(`${m.stores} active, ${m.stores_payouts} can be paid`, `${m.stores} actives, ${m.stores_payouts} peuvent être payées`)} />
          <Kpi label={t("Live listings", "Annonces en ligne")} value={m.listings} sub={t(`+${m.listings_new} · ${m.rent_offers} rent · ${m.sale_offers} sale · ${m.free_offers} free`, `+${m.listings_new} · ${m.rent_offers} location · ${m.sale_offers} vente · ${m.free_offers} gratuit`)} tone="text-rent" />
          <Kpi label={t("Open requests", "Demandes ouvertes")} value={m.requests_open} sub={t(`${m.requests_unanswered} unanswered`, `${m.requests_unanswered} sans réponse`)} tone="text-want" />
          <Kpi label={t("Visits from shares", "Visites par partages")} value={m.visits} sub={m.top_channels[0] ? t(`Top: ${m.top_channels[0].channel}`, `En tête : ${m.top_channels[0].channel}`) : t("No shared-link visits yet", "Aucune visite par lien partagé pour l'instant")} />
          <Kpi label={t("Paid orders", "Commandes payées")} value={m.orders} sub={t(`${cad(m.gmv_cents)} in sales`, `${cad(m.gmv_cents, true)} en ventes`)} tone="text-kelp" />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="plan" className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="plan" className="flex items-center gap-3 text-lg font-semibold"><AgentAvatar agentKey="orchestrator" size="sm" />{t("Today's plan", "Plan du jour")}</h2>
            {agents.get("orchestrator")?.enabled ? (
              <form action={runAgentAction}>
                <input type="hidden" name="key" value="orchestrator" /><input type="hidden" name="back" value="/agents" />
                <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3.5 text-sm font-semibold hover:border-ink">{t("Write a new plan", "Rédiger un nouveau plan")}</button>
              </form>
            ) : null}
          </div>
          {plan ? (
            <>
              <p className="text-sm text-zinc-500">{t("From the Growth Director", "Du Directeur de la croissance")}, {timeAgo(plan.created_at, now, fr)}</p>
              <pre className="whitespace-pre-wrap rounded-xl bg-fog p-4 font-sans text-[15px] leading-relaxed text-zinc-800">{plan.body}</pre>
            </>
          ) : (
            <p className="text-zinc-600">{t("No plan yet. Switch on the team, or open the", "Pas encore de plan. Activez l'équipe, ou ouvrez le")} <Link href="/agents/orchestrator" className="font-semibold text-rent underline">{t("Growth Director", "Directeur de la croissance")}</Link> {t("and run it.", "et lancez-le.")}</p>
          )}
        </section>

        <section aria-labelledby="playbook" className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="playbook" className="text-lg font-semibold">{t("Launch playbook", "Plan de lancement")}</h2>
            <span className="text-sm font-semibold text-zinc-600">{progress} {t("of", "sur")} {playbook.length}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-fog" role="progressbar" aria-valuemin={0} aria-valuemax={playbook.length} aria-valuenow={progress} aria-label={t("Launch playbook progress", "Progrès du plan de lancement")}>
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
                  <span className="sr-only">{p.done ? t("done", "fait") : t("to do", "à faire")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="team" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="team" className="text-lg font-semibold">{t("Your team", "Votre équipe")}</h2>
          {team.priority ? <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-white">{t("Today's priority", "Priorité du jour")} : {PRIORITY[team.priority] ?? team.priority}</span> : null}
        </div>
        <p className="text-sm text-zinc-600">{t("They work in order: the Growth Director sets the priority and gives each agent a job; the analysts find the facts; the writers turn them into posts, pages and invitations, building on what the others made.", "Ils travaillent dans l'ordre : le Directeur de la croissance fixe la priorité et donne une tâche à chaque agent; les analystes trouvent les faits; les rédacteurs en font des publications, des pages et des invitations, en s'appuyant sur le travail des autres.")}</p>
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {GROWTH_AGENTS.map((a) => {
            const row = agents.get(a.key);
            const last = lastRun.get(a.key);
            const n = pending.get(a.key) ?? 0;
            const at = agentText(a, fr);
            return (
              <li key={a.key} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
                <div className="flex items-start gap-3">
                  <AgentAvatar agentKey={a.key} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link href={`/agents/${a.key}`} className="font-semibold text-ink hover:underline">{at.name}</Link>
                    <span className="text-sm text-zinc-600">{at.role}</span>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${row?.enabled ? "bg-kelp/10 text-kelp" : "bg-fog text-zinc-600"}`}>
                    {row?.enabled ? (row.auto_daily ? t("On · daily", "Actif · chaque jour") : t("On", "Actif")) : t("Off", "Inactif")}
                  </span>
                </div>
                {team.assignments?.[a.key] ? (
                  <p className="rounded-xl bg-fog p-3 text-sm text-ink"><span className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">{t("Today's job", "Tâche du jour")}</span>{team.assignments[a.key]}</p>
                ) : <p className="line-clamp-3 text-sm text-zinc-700">{at.mission}</p>}
                <p className="mt-auto text-xs text-zinc-500">
                  {n ? <><span className="font-semibold text-ink">{t(`${n} waiting`, `${n} en attente`)}</span> · </> : null}
                  {last ? `${t("Last run", "Dernière exécution")} ${timeAgo(last.created_at, now, fr)}${last.model === "template" ? t(" (built-in)", " (intégré)") : ""}` : t("Never run", "Jamais exécuté")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {row?.enabled ? (
                    <form action={runAgentAction}>
                      <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value="/agents" />
                      <button className="press inline-flex h-10 items-center rounded-lg bg-ink px-3.5 text-sm font-semibold text-white hover:bg-zinc-800">{t("Run now", "Lancer")}</button>
                    </form>
                  ) : (
                    <form action={configureAgentAction}>
                      <input type="hidden" name="key" value={a.key} /><input type="hidden" name="back" value="/agents" />
                      <input type="hidden" name="enabled" value="on" /><input type="hidden" name="auto" value="on" />
                      <input type="hidden" name="autonomy" value="1" /><input type="hidden" name="limit" value={row?.daily_run_limit ?? 20} />
                      <button className="press inline-flex h-10 items-center rounded-lg bg-ink px-3.5 text-sm font-semibold text-white hover:bg-zinc-800">{t("Switch on", "Activer")}</button>
                    </form>
                  )}
                  <Link href={`/agents/${a.key}`} className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3.5 text-sm font-semibold hover:border-ink">{t("Open", "Ouvrir")}</Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="waiting" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="waiting" className="text-lg font-semibold">{t("Waiting for you", "En attente de vous")}</h2>
          {drafts.length > 4 ? <Link href="/agents/queue" className="text-sm font-semibold text-rent hover:underline">{t(`See all ${drafts.length}`, `Voir les ${drafts.length}`)}</Link> : null}
        </div>
        {drafts.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {drafts.filter((d) => d.kind !== "plan").slice(0, 4).map((d) => <DraftCard key={d.id} d={d} back="/agents" now={now} fr={fr} />)}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">{t("Nothing waiting. Run the team to get fresh drafts.", "Rien en attente. Faites travailler l'équipe pour de nouveaux brouillons.")}</p>
        )}
      </section>

      <section aria-labelledby="activity" className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 id="activity" className="text-lg font-semibold">{t("Recent activity", "Activité récente")}</h2>
        {runs.length ? (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {runs.slice(0, 10).map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                <AgentAvatar agentKey={r.agent_key} size="sm" />
                <span className="font-medium text-ink">{(() => { const a = GROWTH_AGENTS.find((x) => x.key === r.agent_key); return a ? agentText(a, fr).name : r.agent_key; })()}</span>
                <span className="text-zinc-600">{r.status === "ok" ? (r.model === "template" ? t("built-in writer", "rédacteur intégré") : t("AI", "IA")) : r.status}{r.note ? ` · ${r.note}` : ""}</span>
                <span className="ml-auto text-zinc-500">{timeAgo(r.created_at, now, fr)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-zinc-600">{t("No runs yet.", "Aucune exécution pour l'instant.")}</p>}
      </section>
    </div>
  );
}

export default function AgentsPage(props: { searchParams: SP }) {
  return (
    <main className="w-full">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><CommandCenter {...props} /></Suspense>
    </main>
  );
}
