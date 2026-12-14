import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { retentionPolicies, retentionPreview, staffClosureRequests } from "@/modules/privacy/closure";
import { SetupProblem } from "../setup-problem";
import { closeAccountAction, retentionAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Privacy", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  closed: ["Account closed and sign-in blocked.", "Compte fermé et connexion bloquée."],
  closed_signin_open: ["Account closed, but blocking sign-in failed. Ban the user in Supabase Auth by hand.", "Compte fermé, mais le blocage de la connexion a échoué. Bannissez la personne manuellement dans Supabase Auth."],
  blocked: ["Can't close yet: something is still open (see the list).", "Impossible de fermer pour l'instant : quelque chose est encore ouvert (voir la liste)."], not_open: ["That request is already handled.", "Cette demande est déjà traitée."],
  confirm: ["Tick the box to confirm.", "Cochez la case pour confirmer."], not_authorized: ["Your staff role can't do that.", "Votre rôle ne permet pas cela."], invalid_days: ["Keep periods are 30 to 3,650 days.", "Les durées de conservation vont de 30 à 3 650 jours."],
  retention_saved: ["Retention policy saved.", "Politique de conservation enregistrée."], failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."],
};
const BLOCKERS: Record<string, [string, string]> = {
  open_orders_as_customer: ["Open orders as a customer", "Commandes ouvertes comme client"], open_orders_at_own_store: ["Open orders at a store they own", "Commandes ouvertes dans sa boutique"],
  deposits_held: ["Deposits still held", "Dépôts encore retenus"], store_payouts_due: ["Payouts still due to their store", "Versements encore dus à sa boutique"],
};
const day = (iso: string, fr = false) => new Date(iso).toLocaleDateString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" });

async function Privacy({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/privacy");
  const { fr, t } = await staffT();
  const i = fr ? 1 : 0;
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["support", "compliance", "admin", "super_admin"])) return <p className="text-zinc-600">{t("Your staff role can't handle privacy requests.", "Votre rôle ne permet pas de traiter les demandes de confidentialité.")}</p>;
  const { notice } = await searchParams;
  const [requests, policies, preview] = await Promise.all([staffClosureRequests(user.id), retentionPolicies(), retentionPreview()]);
  const due = new Map(preview.map((p) => [p.data_kind, p.due]));
  const superAdmin = roles.includes("super_admin");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Privacy", "Confidentialité")}</h1>
        <p className="text-sm text-zinc-600">{t("Account closures and data retention. See docs/PRIVACY_MODEL.md: retention periods are proposals until a privacy review approves them.", "Fermetures de comptes et conservation des données. Voir docs/PRIVACY_MODEL.md : les durées de conservation sont des propositions jusqu'à l'approbation d'un examen de confidentialité.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][i]}</p> : null}

      <section aria-labelledby="closures" className="flex flex-col gap-3">
        <h2 id="closures" className="text-lg font-semibold">{t("Account closure requests", "Demandes de fermeture de compte")}</h2>
        {requests.length === 0 ? <p className="text-zinc-600">{t("None.", "Aucune.")}</p> : (
          <ul className="flex flex-col gap-3">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
                <p><span className="font-medium">{r.display_name}</span> · {t("asked", "demandé le")} {day(r.created_at, fr)} · {r.status}</p>
                {r.reason ? <p className="text-zinc-700">“{r.reason}”</p> : null}
                {r.status === "open" ? (r.blockers.length ? (
                  <ul className="list-disc pl-5 text-warn">{r.blockers.map((b) => { const [k, n] = b.split(" "); return <li key={b}>{BLOCKERS[k]?.[i] ?? k} {n}</li>; })}</ul>
                ) : (
                  <form action={closeAccountAction} className="flex flex-col gap-2">
                    <input type="hidden" name="requestId" value={r.id} />
                    <input name="note" maxLength={1000} placeholder={t("Note (optional)", "Note (facultatif)")} className={`${inputClass} max-w-md`} />
                    <label className="flex items-center gap-2"><input type="checkbox" name="confirm" /> {t("Remove their name, phone, home address and team access, hide their stores, and block sign-in. Orders and payments stay for record keeping.", "Retirer son nom, son téléphone, son adresse et ses accès d'équipe, masquer ses boutiques et bloquer la connexion. Les commandes et paiements restent pour la tenue des registres.")}</label>
                    <button type="submit" className="w-fit rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">{t("Close account", "Fermer le compte")}</button>
                  </form>
                )) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500">{t("Also ask Stripe to redact any Identity verification for the person (Stripe dashboard), since ID images live there, not here.", "Demandez aussi à Stripe d'effacer toute vérification d'identité de la personne (tableau de bord Stripe), puisque les images de pièces d'identité y sont conservées, pas ici.")}</p>
      </section>

      <section aria-labelledby="retention" className="flex flex-col gap-3">
        <h2 id="retention" className="text-lg font-semibold">{t("Data retention", "Conservation des données")}</h2>
        <p className="text-sm text-zinc-600">{t("The hourly job removes data only for policies a super admin has turned on. “Due” is what would be removed now.", "La tâche horaire retire des données seulement pour les politiques activées par un super administrateur. « À retirer » indique ce qui serait retiré maintenant.")}</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {policies.map((p) => (
            <li key={p.data_kind} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">{p.data_kind.replace(/_/g, " ")} · {p.enabled ? `${t("on since", "activée depuis le")} ${p.approved_at ? day(p.approved_at, fr) : "?"}` : t("off", "désactivée")}</span>
                <span className="text-zinc-600">{p.description} {t("Due now", "À retirer maintenant")} : {due.get(p.data_kind) ?? 0}.</span>
              </div>
              {superAdmin ? (
                <form action={retentionAction} className="flex items-center gap-2">
                  <input type="hidden" name="kind" value={p.data_kind} />
                  <label className="sr-only" htmlFor={`d-${p.data_kind}`}>{t("Keep days", "Jours de conservation")}</label>
                  <input id={`d-${p.data_kind}`} name="days" type="number" min={30} max={3650} defaultValue={p.keep_days} className={`${inputClass} w-24`} />
                  <button type="submit" name="enabled" value={p.enabled ? "0" : "1"} className="rounded-lg border border-line-strong px-3 py-2 font-medium">{p.enabled ? t("Turn off", "Désactiver") : t("Approve and turn on", "Approuver et activer")}</button>
                </form>
              ) : <span className="text-zinc-500">{p.keep_days} {t("days", "jours")}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function AdminPrivacyPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Privacy searchParams={searchParams} /></Suspense>
    </main>
  );
}
