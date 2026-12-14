import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { listReviewsForStaff } from "@/modules/reviews/reviews";
import { stars } from "@/modules/reviews/schema";
import { SetupProblem } from "../setup-problem";
import { moderateAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Reviews", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = { hidden: ["Review hidden.", "Avis masqué."], restored: ["Review restored.", "Avis rétabli."], reason_required: ["Give a reason for hiding it.", "Indiquez pourquoi vous le masquez."],
  failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."], not_allowed: ["Your staff role can't moderate reviews.", "Votre rôle ne permet pas de modérer les avis."] };

async function Queue({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/reviews");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) return <p className="text-zinc-600">{t("Your staff role can't moderate reviews.", "Votre rôle ne permet pas de modérer les avis.")}</p>;
  const { notice } = await searchParams;
  const reviews = await listReviewsForStaff();
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Reviews", "Avis")}</h1>
        <p className="text-sm text-zinc-600">{t("Reported reviews first. Hide a review only when it breaks the rules: abuse or threats, private details (addresses, phone numbers), or not about a real order. Low ratings alone are not a reason.", "Les avis signalés d'abord. Masquez un avis seulement s'il enfreint les règles : injures ou menaces, renseignements privés (adresses, numéros), ou sans lien avec une vraie commande. Une mauvaise note seule n'est pas une raison.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      {reviews.length === 0 ? <p className="text-zinc-600">{t("No reviews yet.", "Aucun avis pour l'instant.")}</p> : (
        <ul className="flex flex-col gap-3">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 text-sm">
              <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium">{r.organizations?.display_name}</span>
                <span className="text-zinc-600"> · {new Date(r.created_at).toLocaleDateString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" })}{r.item_title ? ` · ${r.item_title}` : ""}</span>
                {r.status === "hidden" ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">{t("Hidden", "Masqué")} : {r.hidden_reason}</span> : null}</p>
              {r.reported_at ? <p className="rounded bg-amber-50 p-2 text-amber-900">{t("Reported by the store", "Signalé par la boutique")} : {r.report_reason}</p> : null}
              {r.body ? <p className="whitespace-pre-line text-zinc-800">{r.body}</p> : null}
              {r.vendor_reply ? <p className="text-zinc-600">{t("Store's reply", "Réponse de la boutique")} : {r.vendor_reply}</p> : null}
              <form action={moderateAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="reviewId" value={r.id} />
                {r.status === "published" ? (<>
                  <input type="hidden" name="hide" value="1" />
                  <input name="reason" required maxLength={500} placeholder={t("Reason (shown to the store)", "Raison (montrée à la boutique)")} className={`${inputClass} max-w-sm`} />
                  <button type="submit" className="rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">{t("Hide", "Masquer")}</button>
                </>) : <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-medium">{t("Restore", "Rétablir")}</button>}
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminReviewsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Queue searchParams={searchParams} /></Suspense>
    </main>
  );
}
