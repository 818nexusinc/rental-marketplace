import type { SaleReturnStatus } from "@/modules/booking/sale-returns";
import { requestReturnAction, withdrawReturnAction } from "./actions";

const NOTICES: Record<string, [string, string]> = {
  contact_blocked: ["Not saved: remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.", "Non enregistré : retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application."],
  requested: ["Return requested. The store will answer here.", "Retour demandé. La boutique répondra ici."],
  withdrawn: ["Return request withdrawn.", "Demande de retour retirée."],
  reason_required: ["Say why you're returning it.", "Dites pourquoi vous le retournez."],
  window_closed: ["The return window has closed.", "Le délai de retour est terminé."],
  already_requested: ["You've already asked to return this.", "Vous avez déjà demandé ce retour."],
};

const STATUS: Record<string, [string, string]> = {
  requested: ["Return requested: waiting for the store.", "Retour demandé : en attente de la boutique."],
  accepted: ["The store accepted your return. Bring the item back as arranged; the store refunds you once it has it.", "La boutique a accepté votre retour. Rapportez l'article comme convenu; la boutique vous rembourse dès qu'elle l'a."],
  declined: ["The store declined your return.", "La boutique a refusé votre retour."],
  refunded: ["Returned and refunded.", "Retourné et remboursé."],
  withdrawn: ["You withdrew your return request.", "Vous avez retiré votre demande de retour."],
};

export function ReturnBox({ orderNumber, status, notice, fr, locale }: { orderNumber: string; status: SaleReturnStatus; notice?: string; fr: boolean; locale: string }) {
  const t = (en: string, f: string) => (fr ? f : en);
  if (status.reason === "giveaway" || (status.return_days === 0 && !status.request_status)) return null;
  const until = status.return_until ? new Date(status.return_until).toLocaleDateString(locale, { month: "long", day: "numeric", timeZone: "America/Moncton" }) : null;
  return (
    <section aria-labelledby="returns" className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
      <h2 id="returns" className="font-semibold text-zinc-900">{t("Returns", "Retours")}</h2>
      {notice && NOTICES[notice] ? <p role="status" className="rounded bg-zinc-50 p-2">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      <p className="text-zinc-700">{t(`This store accepts returns within ${status.return_days} days of pick-up or delivery`, `Cette boutique accepte les retours dans les ${status.return_days} jours suivant la cueillette ou la livraison`)}{until ? t(` (until ${until}).`, ` (jusqu'au ${until}).`) : "."}
        {status.store_policy_note ? <> {t("Store's conditions:", "Conditions de la boutique :")} “{status.store_policy_note}”</> : null}</p>
      {status.request_status && STATUS[status.request_status] ? <p className="font-medium">{fr ? STATUS[status.request_status][1] : STATUS[status.request_status][0]}</p> : null}
      {status.store_note ? <p className="rounded bg-zinc-50 p-2">{t("Store's note:", "Note de la boutique :")} {status.store_note}</p> : null}
      {status.request_status === "requested" && status.request_id ? (
        <form action={withdrawReturnAction}>
          <input type="hidden" name="order" value={orderNumber} />
          <input type="hidden" name="requestId" value={status.request_id} />
          <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-medium">{t("Withdraw my request", "Retirer ma demande")}</button>
        </form>
      ) : null}
      {status.eligible ? (
        <form action={requestReturnAction} className="flex flex-col gap-2">
          <input type="hidden" name="order" value={orderNumber} />
          <label className="flex flex-col gap-1 font-medium">{t("Why are you returning it?", "Pourquoi le retournez-vous?")}
            <textarea name="reason" required maxLength={1000} rows={3} className="rounded-lg border border-zinc-300 px-3 py-2 font-normal" />
          </label>
          <button type="submit" className="w-fit rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white">{t("Ask to return it", "Demander un retour")}</button>
        </form>
      ) : null}
    </section>
  );
}
