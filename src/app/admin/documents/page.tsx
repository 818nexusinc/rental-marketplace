import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { pendingDocumentsForStaff } from "@/modules/vendors/documents";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../setup-problem";
import { reviewDocumentAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Store documents", robots: { index: false } };

const NOTICES: Record<string, [string, string]> = {
  approved: ["Verified. The store page shows it.", "Vérifié. La page de la boutique l'affiche."], rejected: ["Not accepted. The store sees your note.", "Non accepté. La boutique voit votre note."],
  already_reviewed: ["Someone already reviewed that document.", "Quelqu'un a déjà examiné ce document."], not_allowed: ["Your role can't review documents.", "Votre rôle ne permet pas d'examiner les documents."], failed: ["That didn't work.", "Ça n'a pas fonctionné."],
};

async function Queue({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { roles } = await requireStaff("/admin/documents");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice } = await searchParams;
  const docs = await pendingDocumentsForStaff();
  const can = hasAny(roles, CAN_MODERATE_REVIEWS);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Licences and permits to check", "Licences et permis à vérifier")}</h1>
      <p className="text-zinc-600">{t("Check the file matches the store and isn't expired. Verifying records that the store holds the document; it isn't a compliance opinion.", "Vérifiez que le fichier correspond à la boutique et n'est pas échu. La vérification consigne que la boutique détient le document; ce n'est pas un avis de conformité.")}</p>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      {docs.length === 0 ? <p className="text-zinc-600">{t("Nothing waiting.", "Rien en attente.")}</p> : (
        <ul className="flex flex-col gap-4">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
              <p><strong>{d.store}</strong> · {d.title} ({d.kind.replace("_", " ")}){d.number ? ` · #${d.number}` : ""}{d.issued_by ? ` · ${d.issued_by}` : ""}{d.expires_on ? ` · ${t("expires", "échéance")} ${d.expires_on}` : ""}</p>
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="w-fit font-semibold text-rent underline">{t("Open file", "Ouvrir le fichier")}</a> : <span>{t("File missing", "Fichier manquant")}</span>}
              {can ? (
                <form action={reviewDocumentAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <label className="flex flex-col gap-1">{t("Note for the store (if not accepted)", "Note pour la boutique (si non accepté)")}<input name="note" maxLength={500} className={inputClass} /></label>
                  <button type="submit" name="decision" value="approved" className={buttonClass}>{t("Verify", "Vérifier")}</button>
                  <button type="submit" name="decision" value="rejected" className="rounded-lg border border-line px-4 py-2 font-semibold">{t("Not accepted", "Non accepté")}</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-4xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Queue searchParams={searchParams} /></Suspense></main>;
}
