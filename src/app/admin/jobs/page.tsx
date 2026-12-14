import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { MIN_SECRET_LENGTH } from "@/modules/jobs/auth";
import { SetupProblem } from "../setup-problem";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Scheduled jobs", robots: { index: false } };

const JOBS = {
  housekeeping: ["Every hour: expires unanswered requests, settles abandoned checkouts with Stripe, frees giveaways not picked up in 14 days, expires lapsed insurance certificates, clears old spam-limit counters.", "Chaque heure : expire les demandes sans réponse, règle les paiements abandonnés avec Stripe, libère les dons non récupérés après 14 jours, expire les certificats d'assurance échus, efface les vieux compteurs anti-pourriel."],
  reminders: ["Every day at 10:00 Atlantic: pick-up and return reminders for today and tomorrow, and the scheduled AI growth agents (drafts only).", "Chaque jour à 10 h, heure de l'Atlantique : rappels de cueillette et de retour pour aujourd'hui et demain, et les agents de croissance IA planifiés (brouillons seulement)."],
} as const;

async function Runs() {
  const { roles } = await requireStaff("/admin/jobs");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["support", "admin", "super_admin"])) return <p className="text-zinc-600">{t("Your staff role can't see scheduled jobs.", "Votre rôle ne permet pas de voir les tâches planifiées.")}</p>;
  const { data, error } = await createSupabaseAdminClient().from("housekeeping_runs")
    .select("id, job, started_at, finished_at, result, error").order("started_at", { ascending: false }).limit(60);
  if (error) return <SetupProblem detail={error.message} />;
  const configured = (process.env.CRON_SECRET ?? "").length >= MIN_SECRET_LENGTH;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Scheduled jobs", "Tâches planifiées")}</h1>
        <p className="text-sm text-zinc-600">
          {configured ? t("Jobs are on. Vercel runs them on the schedule below (production only).", "Les tâches sont actives. Vercel les exécute selon l'horaire ci-dessous (production seulement).")
            : t("Jobs are off: set CRON_SECRET (any random string of 24+ characters) in Vercel and redeploy production.", "Les tâches sont désactivées : réglez CRON_SECRET (une chaîne aléatoire de 24 caractères ou plus) dans Vercel et redéployez la production.")}
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm text-zinc-600">
          {Object.entries(JOBS).map(([k, v]) => <li key={k}><span className="font-medium text-zinc-900">{k}</span> : {v[fr ? 1 : 0]}</li>)}
        </ul>
      </header>
      {(data ?? []).length === 0 ? <p className="text-zinc-600">{t("No runs yet.", "Aucune exécution pour l'instant.")}</p> : (
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((r) => (
            <li key={r.id as number} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.error ? "bg-red-50 text-red-900" : r.finished_at ? "bg-emerald-50 text-emerald-900" : "bg-zinc-100 text-zinc-700"}`}>
                  {r.error ? t("problem", "problème") : r.finished_at ? t("done", "terminé") : t("running", "en cours")}
                </span>
                <span className="font-medium text-zinc-900">{r.job as string}</span>
                <span className="text-zinc-600">{new Date(r.started_at as string).toLocaleString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" })}</span>
              </div>
              <code className="break-all text-xs text-zinc-600">{JSON.stringify(r.result)}</code>
              {r.error ? <p className="text-xs text-red-800">{r.error as string}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Runs /></Suspense>
    </main>
  );
}
