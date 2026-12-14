import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { aiProviderOn } from "@/modules/ai/runner";
import { SetupProblem } from "../setup-problem";
import { configureAgentAction } from "./actions";
import { staffT } from "@/lib/staff-lang";
import { agentText, growthAgent } from "@/modules/growth/agents";

export const metadata = { title: "AI agents", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = { saved: ["Saved.", "Enregistré."], not_built: ["That agent isn't built yet, so it can't be switched on.", "Cet agent n'est pas encore construit; il ne peut pas être activé."],
  autonomy_too_high: ["That's above the agent's autonomy cap.", "C'est au-dessus du plafond d'autonomie de l'agent."], not_authorized: ["Only admins configure agents.", "Seuls les administrateurs configurent les agents."], failed: ["That didn't work.", "Ça n'a pas fonctionné."] };
/** Outside render so the page stays pure. */
function dayAgo() { return new Date(Date.now() - 864e5).toISOString(); }
const LEVELS: [string, string][] = [["0 · Observe", "0 · Observer"], ["1 · Recommend", "1 · Recommander"], ["2 · Prepare (needs approval)", "2 · Préparer (approbation requise)"]];

interface Agent { key: string; name: string; responsibility: string; implemented: boolean; enabled: boolean; autonomy_level: number; max_autonomy: number; daily_run_limit: number; approved_tools: string[] }
interface Run { agent_key: string; status: string; created_at: string; input_tokens: number | null; output_tokens: number | null }

async function Agents({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/ai");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice } = await searchParams;
  const db = createSupabaseAdminClient();
  const since = dayAgo();
  const [{ data: agents }, { data: runs }] = await Promise.all([
    db.from("ai_agents").select("key, name, responsibility, implemented, enabled, autonomy_level, max_autonomy, daily_run_limit, approved_tools").order("implemented", { ascending: false }).order("name"),
    db.from("ai_runs").select("agent_key, status, created_at, input_tokens, output_tokens").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
  ]);
  const today = new Map<string, number>();
  for (const r of (runs ?? []) as Run[]) today.set(r.agent_key, (today.get(r.agent_key) ?? 0) + 1);
  const admin = hasAny(roles, ["admin", "super_admin"]);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("AI agents", "Agents IA")}</h1>
        <p className="text-sm text-zinc-600">{t("Provider", "Fournisseur")} : {aiProviderOn() ? t("on (ANTHROPIC_MODE and key set)", "actif (ANTHROPIC_MODE et clé réglés)") : t("off (set ANTHROPIC_MODE and ANTHROPIC_API_KEY)", "inactif (réglez ANTHROPIC_MODE et ANTHROPIC_API_KEY)")}. {t("Agents start off and are capped at level 2: they suggest and prepare; people approve; deterministic code makes the change. They never touch money, identity, claims or accounts.", "Les agents sont inactifs au départ et plafonnés au niveau 2 : ils suggèrent et préparent; des personnes approuvent; du code déterministe applique le changement. Ils ne touchent jamais à l'argent, à l'identité, aux réclamations ni aux comptes.")}</p>
      </header>
      <p className="rounded-xl border border-line bg-white p-4 text-[15px]">{t("The growth team (marketing, outreach, SEO, seller coaching) has its own area:", "L'équipe de croissance (marketing, démarchage, SEO, coaching des vendeurs) a son propre espace :")} <Link href="/agents" className="font-semibold text-rent underline">{t("AI Growth Team", "Équipe de croissance IA")}</Link>.</p>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      <ul className="flex flex-col gap-3">
        {((agents ?? []) as Agent[]).map((a) => (
          <li key={a.key} className={`flex flex-col gap-2 rounded-xl border p-4 text-sm ${a.implemented ? "border-line" : "border-dashed border-line text-zinc-500"}`}>
            <p><span className="font-medium text-zinc-900">{(() => { const g = growthAgent(a.key); return g ? agentText(g, fr).name : a.name; })()}</span> · {a.implemented ? (a.enabled ? t("on", "actif") : t("off", "inactif")) : t("not built yet", "pas encore construit")} · {t("runs today", "exécutions aujourd'hui")} {today.get(a.key) ?? 0}/{a.daily_run_limit}</p>
            <p>{(() => { const g = growthAgent(a.key); return g && fr ? agentText(g, fr).mission : a.responsibility; })()}{a.approved_tools.length ? ` ${t("Tools", "Outils")} : ${a.approved_tools.join(", ")}.` : ""}</p>
            {a.implemented && admin ? (
              <form action={configureAgentAction} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="key" value={a.key} />
                <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={a.enabled} /> {t("On", "Actif")}</label>
                <label className="flex items-center gap-2">{t("Autonomy", "Autonomie")}
                  <select name="autonomy" defaultValue={a.autonomy_level} className={`${inputClass} w-auto`}>
                    {LEVELS.slice(0, a.max_autonomy + 1).map((l, i) => <option key={i} value={i}>{l[fr ? 1 : 0]}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2">{t("Daily limit", "Limite quotidienne")} <input name="limit" type="number" min={0} max={10000} defaultValue={a.daily_run_limit} className={`${inputClass} w-24`} /></label>
                <button type="submit" className="rounded-lg border border-line-strong px-3 py-1.5 font-medium">{t("Save", "Enregistrer")}</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminAiPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Agents searchParams={searchParams} /></Suspense>
    </main>
  );
}
