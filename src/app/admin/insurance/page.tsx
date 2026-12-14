import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { CAN_REVIEW_INSURANCE, hasAny, requireStaff } from "@/modules/admin/staff";
import { listCertificatesForStaff, type StaffCertificate } from "@/modules/protection/insurance";
import { coverageLabel } from "@/modules/protection/insurance-schema";
import { formatCad } from "@/modules/sharing/format";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../setup-problem";
import { STAFF_NOTICES } from "../notices";
import { reviewCertificateAction } from "./actions";
import { staffT, type T } from "@/lib/staff-lang";

export const metadata = { title: "Insurance certificates", robots: { index: false } };

const day = (d: string, fr = false) => new Date(`${d}T12:00:00`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { year: "numeric", month: "short", day: "numeric" });

function Facts({ c, t, fr }: { c: StaffCertificate; t: T; fr: boolean }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-zinc-500">{t("Store", "Boutique")}</dt>
      <dd>{c.store_handle ? <Link href={`/v/${c.store_handle}`} className="underline">{c.store_name}</Link> : c.store_name}</dd>
      <dt className="text-zinc-500">{t("Coverage", "Couverture")}</dt><dd>{coverageLabel(c.coverage_type, fr)}</dd>
      <dt className="text-zinc-500">{t("Insured", "Assuré")}</dt><dd>{c.insured_legal_name}</dd>
      <dt className="text-zinc-500">{t("Insurer", "Assureur")}</dt><dd>{c.insurer_name}</dd>
      <dt className="text-zinc-500">{t("Policy", "Police")}</dt><dd>{c.policy_number}</dd>
      <dt className="text-zinc-500">{t("Limit", "Limite")}</dt><dd>{c.limit_cents != null ? formatCad(c.limit_cents, fr ? "fr-CA" : "en-CA") : t("Not given", "Non indiquée")}</dd>
      <dt className="text-zinc-500">{t("Dates", "Dates")}</dt><dd>{day(c.effective_on, fr)} {t("to", "au")} {day(c.expires_on, fr)}</dd>
      <dt className="text-zinc-500">{t("File", "Fichier")}</dt>
      <dd>{c.document_url ? <a href={c.document_url} target="_blank" rel="noreferrer" className="text-emerald-800 underline">{t("Open certificate", "Ouvrir le certificat")}</a> : t("Missing", "Manquant")}
        {c.document_sha256 ? <span className="ml-2 font-mono text-xs text-zinc-400" title={t("SHA-256 of the uploaded file", "SHA-256 du fichier téléversé")}>{c.document_sha256.slice(0, 12)}…</span> : null}</dd>
    </dl>
  );
}

async function Queue({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { roles } = await requireStaff("/admin/insurance");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const canReview = hasAny(roles, CAN_REVIEW_INSURANCE);
  const { notice } = await searchParams;
  const n = notice ? STAFF_NOTICES[notice] : undefined;
  let data;
  try {
    data = await listCertificatesForStaff();
  } catch (e) {
    return <SetupProblem detail={e instanceof Error ? e.message : String(e)} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Insurance certificates", "Certificats d'assurance")}</h1>
        <p className="text-sm text-zinc-600">
          {t("Check each certificate against the file: the insured name matches the store, the dates and policy number match, and the insurer is real. Verifying gives the store a public “Insurance certificate verified” badge until the end date. It does not make any order insured.",
            "Comparez chaque certificat au fichier : le nom de l'assuré correspond à la boutique, les dates et le numéro de police concordent, et l'assureur existe. La vérification donne à la boutique un badge public « Certificat d'assurance vérifié » jusqu'à la date de fin. Elle ne rend aucune commande assurée.")}
        </p>
      </header>
      {n ? <p role={n.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${n.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{fr ? n.fr : n.text}</p> : null}

      <section aria-labelledby="pending" className="flex flex-col gap-3">
        <h2 id="pending" className="text-xl font-semibold text-zinc-900">{t("Waiting for review", "En attente de révision")} ({data.pending.length})</h2>
        {data.pending.length === 0 ? <p className="text-zinc-600">{t("Nothing waiting.", "Rien en attente.")}</p> : data.pending.map((c) => (
          <article key={c.id} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
            <p className="text-xs text-zinc-500">{t("Uploaded", "Téléversé")} {new Date(c.created_at).toLocaleString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" })}</p>
            <Facts c={c} t={t} fr={fr} />
            {canReview ? (
              <form action={reviewCertificateAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="certificateId" value={c.id} />
                <input name="note" placeholder={t("Note for the store (required to reject)", "Note pour la boutique (obligatoire pour refuser)")} aria-label={t("Note for the store", "Note pour la boutique")} className={`${inputClass} w-72`} />
                <button name="decision" value="verify" className={buttonClass}>{t("Verify", "Vérifier")}</button>
                <button name="decision" value="reject" className="text-sm text-red-800 underline">{t("Reject", "Refuser")}</button>
              </form>
            ) : <p className="text-sm text-zinc-500">{t("Your staff role can view but not decide.", "Votre rôle permet de consulter, mais pas de décider.")}</p>}
          </article>
        ))}
      </section>

      <section aria-labelledby="verified" className="flex flex-col gap-3">
        <h2 id="verified" className="text-xl font-semibold text-zinc-900">{t("Verified and current", "Vérifiés et en vigueur")} ({data.verified.length})</h2>
        {data.verified.length === 0 ? <p className="text-zinc-600">{t("None yet.", "Aucun pour l'instant.")}</p> : data.verified.map((c) => (
          <details key={c.id} className="rounded-xl border border-zinc-200 p-4">
            <summary className="cursor-pointer font-medium text-zinc-900">{c.store_name} : {coverageLabel(c.coverage_type, fr)}, {t("until", "jusqu'au")} {day(c.expires_on, fr)}</summary>
            <div className="mt-3 flex flex-col gap-3">
              <Facts c={c} t={t} fr={fr} />
              {canReview ? (
                <form action={reviewCertificateAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="certificateId" value={c.id} />
                  <input name="note" required placeholder={t("Why (e.g. policy cancelled)", "Pourquoi (p. ex. police annulée)")} aria-label={t("Reason for revoking", "Raison de la révocation")} className={`${inputClass} w-72`} />
                  <button name="decision" value="revoke" className="text-sm text-red-800 underline">{t("Revoke", "Révoquer")}</button>
                </form>
              ) : null}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}

export default function InsuranceReviewPage(props: { searchParams: Promise<{ notice?: string }> }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Queue searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
