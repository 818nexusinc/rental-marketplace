import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { RETURN_WINDOWS, storeReturnPolicy, storeReturnRequests } from "@/modules/booking/sale-returns";
import { storeRefundable } from "@/modules/booking/store-refunds";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { answerAction, policyAction, refundReturnAction } from "./actions";

export const generateMetadata = localTitle("Returns", "Retours");

type SP = Promise<{ store?: string; notice?: string }>;

const NOTICES: Record<string, [string, string]> = {
  policy_saved: ["Returns policy saved. It applies to new orders only.", "Politique de retour enregistrée. Elle s'applique aux nouvelles commandes seulement."],
  accepted: ["Return accepted. Refund the buyer once the item is back.", "Retour accepté. Remboursez l'acheteur une fois l'article revenu."],
  declined: ["Return declined. The buyer sees your note.", "Retour refusé. L'acheteur voit votre note."],
  note_required: ["Say why you're declining (the buyer sees it).", "Dites pourquoi vous refusez (l'acheteur le voit)."],
  already_answered: ["That request was already answered.", "Cette demande a déjà reçu une réponse."],
  store_refunded: ["Refunded. The return is closed.", "Remboursé. Le retour est fermé."],
  store_refunded_reversed: ["Refunded; your share was taken back from the payout already sent.", "Remboursé; votre part a été reprise sur le versement déjà envoyé."],
  store_refund_not_allowed: ["Only the store's owner can refund, and only on orders paid online.", "Seul le propriétaire peut rembourser, et seulement les commandes payées en ligne."],
  store_refund_followup: ["The refund went through but needs our team to finish the books. We've opened a case.", "Le remboursement est passé, mais notre équipe doit compléter la comptabilité. Un dossier est ouvert."],
  not_allowed: ["Only the owner or a manager can do that.", "Seuls le propriétaire ou un gestionnaire peuvent faire cela."],
  contact_blocked: ["Not saved: remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.", "Non enregistré : retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

async function Returns({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/returns");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const canAnswer = canManageListings(store.role);
  const [policy, requests] = await Promise.all([storeReturnPolicy(store.id), storeReturnRequests(store.id)]);
  const accepted = requests.filter((r) => r.status === "accepted").map((r) => r.order_number);
  const refundable = store.role === "owner" ? await storeRefundable(store.id, accepted) : new Map();
  const money = (c: number) => formatCad(c, user.locale);
  const STATUS: Record<string, string> = { requested: t("Waiting for you", "En attente de vous"), accepted: t("Accepted: refund once it's back", "Accepté : remboursez au retour"),
    declined: t("Declined", "Refusé"), refunded: t("Refunded", "Remboursé"), withdrawn: t("Withdrawn by the buyer", "Retiré par l'acheteur") };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Returns", "Retours")}</h1>
        <p className="text-zinc-700">{t("Your returns policy for things you sell. Rentals and giveaways don't have returns.", "Votre politique de retour pour ce que vous vendez. Les locations et les dons n'ont pas de retours.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}

      <form action={policyAction} className="flex flex-col gap-3 rounded-xl border border-line p-4 text-sm">
        <input type="hidden" name="organizationId" value={store.id} />
        <fieldset className="flex flex-wrap gap-4" disabled={!canAnswer}>
          <legend className="mb-2 font-medium">{t("Buyers can return a purchase within", "Les acheteurs peuvent retourner un achat dans les")}</legend>
          {RETURN_WINDOWS.map((d) => (
            <label key={d} className="flex items-center gap-2">
              <input type="radio" name="days" value={d} defaultChecked={policy.days === d} />
              {d === 0 ? t("No returns", "Aucun retour") : t(`${d} days`, `${d} jours`)}
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1 font-medium">{t("Conditions (optional, shown to buyers)", "Conditions (facultatif, affichées aux acheteurs)")}
          <input name="note" maxLength={300} defaultValue={policy.note} placeholder={t("e.g. Unused and in the original box", "p. ex. Inutilisé et dans la boîte d'origine")} className={inputClass} disabled={!canAnswer} />
        </label>
        <p className="text-zinc-600">{t("Changes apply to new orders only. Each order keeps the policy shown when it was bought.", "Les changements s'appliquent aux nouvelles commandes seulement. Chaque commande garde la politique affichée au moment de l'achat.")}</p>
        {canAnswer ? <button type="submit" className={`${buttonClass} self-start`}>{t("Save policy", "Enregistrer")}</button> : null}
      </form>

      <section aria-labelledby="requests" className="flex flex-col gap-3">
        <h2 id="requests" className="text-lg font-semibold">{t("Return requests", "Demandes de retour")}</h2>
        {requests.length === 0 ? <p className="text-zinc-600">{t("No return requests yet.", "Aucune demande de retour pour l'instant.")}</p> : (
          <ul className="flex flex-col gap-3">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
                <p><span className="font-medium">{r.title}</span> · {r.buyer_name} · {r.order_number} · {money(r.paid_cents)}</p>
                <p className="text-zinc-600">{STATUS[r.status] ?? r.status}</p>
                <p className="whitespace-pre-line">“{r.reason}”</p>
                {r.store_note ? <p className="rounded bg-zinc-50 p-2">{t("Your note:", "Votre note :")} {r.store_note}</p> : null}
                {r.status === "requested" && canAnswer ? (
                  <form action={answerAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="requestId" value={r.id} />
                    <input name="note" maxLength={1000} placeholder={t("Note to the buyer (needed to decline)", "Note à l'acheteur (requise pour refuser)")} className={`${inputClass} max-w-sm`} />
                    <button type="submit" name="accept" value="1" className="rounded-lg bg-kelp px-3 py-2 font-medium text-white">{t("Accept", "Accepter")}</button>
                    <button type="submit" name="accept" value="0" className="rounded-lg border border-line-strong px-3 py-2 font-medium">{t("Decline", "Refuser")}</button>
                  </form>
                ) : null}
                {r.status === "accepted" && refundable.get(r.order_number) ? (
                  <form action={refundReturnAction}>
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="order" value={r.order_number} />
                    <button type="submit" className="rounded-lg bg-ink px-3 py-2 font-medium text-white">
                      {t(`It's back: refund ${money(refundable.get(r.order_number)!.refundable_cents)}`, `Il est revenu : rembourser ${money(refundable.get(r.order_number)!.refundable_cents)}`)}
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function ReturnsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Returns searchParams={searchParams} /></Suspense>
    </main>
  );
}
