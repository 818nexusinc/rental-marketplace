import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { stars } from "@/modules/reviews/schema";
import { listCustomerRatingsForStaff } from "@/modules/trust/rating-disputes";
import { SetupProblem } from "../setup-problem";
import { moderateRatingAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Customer ratings", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = { hidden: ["Rating removed from the customer's average.", "Évaluation retirée de la moyenne du client."], restored: ["Rating restored.", "Évaluation rétablie."],
  reason_required: ["Give a reason (the customer sees it).", "Indiquez une raison (le client la voit)."], failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."], not_allowed: ["Your staff role can't moderate ratings.", "Votre rôle ne permet pas de modérer les évaluations."] };
const when = (iso: string, fr = false) => new Date(iso).toLocaleDateString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" });

async function Queue({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/ratings");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) return <p className="text-zinc-600">{t("Your staff role can't moderate ratings.", "Votre rôle ne permet pas de modérer les évaluations.")}</p>;
  const { notice } = await searchParams;
  const ratings = await listCustomerRatingsForStaff(user.id);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Customer ratings", "Évaluations des clients")}</h1>
        <p className="text-sm text-zinc-600">{t("Stores' ratings of customers. Disputed ones first. Remove a rating only when it breaks the rules: abuse or threats, private details, or not about the order. A low rating alone is not a reason. Removed ratings stay on record but leave the average stores see.", "Les évaluations des clients par les boutiques. Les contestées d'abord. Retirez une évaluation seulement si elle enfreint les règles : injures ou menaces, renseignements privés, ou sans lien avec la commande. Une mauvaise note seule n'est pas une raison. Les évaluations retirées restent au dossier, mais sortent de la moyenne que voient les boutiques.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      {ratings.length === 0 ? <p className="text-zinc-600">{t("No ratings yet.", "Aucune évaluation pour l'instant.")}</p> : (
        <ul className="flex flex-col gap-3">
          {ratings.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 text-sm">
              <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium">{r.store_name}</span> {t("rated", "a évalué")} <span className="font-medium">{r.customer_name ?? t("a customer", "un client")}</span>
                <span className="text-zinc-600"> · {when(r.rated_at, fr)} · <Link href={`/admin/orders/${r.order_number}`} className="underline">{r.order_number}</Link></span>
                {r.hidden ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">{t("Removed", "Retirée")} : {r.hidden_reason}</span> : null}</p>
              {r.note ? <p className="whitespace-pre-line text-zinc-800">“{r.note}”</p> : null}
              {r.disputed_at ? <p className="rounded bg-amber-50 p-2 text-amber-900">{t("Disputed by the customer on", "Contestée par le client le")} {when(r.disputed_at, fr)} : {r.dispute_reason}</p> : null}
              <form action={moderateRatingAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="ratingId" value={r.id} />
                {!r.hidden ? (<>
                  <input type="hidden" name="hide" value="1" />
                  <input name="reason" required maxLength={500} placeholder={t("Reason (shown to the customer)", "Raison (montrée au client)")} className={`${inputClass} max-w-sm`} />
                  <button type="submit" className="rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">{t("Remove", "Retirer")}</button>
                </>) : <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-medium">{t("Restore", "Rétablir")}</button>}
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminRatingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Queue searchParams={searchParams} /></Suspense>
    </main>
  );
}
