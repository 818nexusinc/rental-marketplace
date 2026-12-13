import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { InspectionGallery } from "@/components/inspection-gallery";
import { InspectionUploader } from "@/components/inspection-uploader";
import { getCancellationQuote } from "@/modules/booking/cancellations";
import { orderDeliveryAddress } from "@/modules/booking/delivery";
import { listInspectionPhotos, type InspectionSet } from "@/modules/booking/inspections";
import { expireStaleRequests, getMyOrder } from "@/modules/booking/orders";
import { reviewStateForOrder } from "@/modules/reviews/reviews";
import { getConversation, markRead } from "@/modules/messages/messages";
import { OrderConversation } from "@/components/order-conversation";
import { stars } from "@/modules/reviews/schema";
import { formatCad } from "@/modules/sharing/format";
import { ReviewForm } from "./review-form";
import { ReturnBox } from "./return-box";
import { saleReturnStatus } from "@/modules/booking/sale-returns";
import { ORDER_STATUS } from "../status";
import { cancelClaimAction, cancelOrderAction, cancelRequestAction, payRequestAction, uploadRenterPhoto } from "./actions";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Order", "Commande");

type Props = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The renter's own condition photos: while the item is waiting or out, they can add photos at
 * pick-up and at return (their record if the store later reports damage). The store's photos show read-only.
 */
function RenterPhotos({ bookingId, status, set, fr }: { bookingId: string; status: string | null; set?: InspectionSet; fr: boolean }) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const mine = (k: "customer_receipt" | "return") => (set?.[k] ?? []).filter((p) => p.takenBy === "renter").map((p) => p.url);
  const pickup = status === "confirmed" || status === "active";
  const back = status === "active" || status === "returned" || status === "disputed";
  const hint = t("Photograph every side and any existing marks: they're your record if the store reports damage. Photos are kept as evidence and can't be deleted.",
    "Photographiez chaque côté et toute marque existante : c'est votre preuve si la boutique signale un dommage. Les photos sont conservées comme preuve et ne peuvent pas être supprimées.");
  return (
    <div className="mt-2 flex flex-col gap-2">
      {pickup ? <InspectionUploader bookingId={bookingId} stage="customer_receipt" initial={mine("customer_receipt")} fr={fr} upload={uploadRenterPhoto} hint={hint}
        label={t("Your photos at pick-up: take them before you leave with it", "Vos photos à la prise en charge : prenez-les avant de partir avec l'article")} /> : null}
      {back ? <InspectionUploader bookingId={bookingId} stage="return" initial={mine("return")} fr={fr} upload={uploadRenterPhoto} hint={hint}
        label={t("Your photos at return: take them when you hand it back", "Vos photos au retour : prenez-les quand vous le rapportez")} /> : null}
      <InspectionGallery set={set} fr={fr} only={pickup || back ? "store" : undefined} />
    </div>
  );
}

function localDay(iso: string | null, locale: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat(locale, { timeZone: "America/Moncton", weekday: "short", month: "long", day: "numeric", year: "numeric" }).format(new Date(iso));
}

async function OrderView({ params, searchParams }: Props) {
  const { number } = await params;
  const user = await requireUser(`/orders/${number}`);
  await expireStaleRequests();
  const order = await getMyOrder(user.id, number);
  if (!order) notFound();
  const fr = user.locale === "fr-CA";
  const money = (c: number) => formatCad(c, user.locale);
  const s = ORDER_STATUS[order.status];
  const isSale = order.items.some((it) => it.kind === "sale");
  const isRental = order.items.some((it) => it.kind === "rental");
  const giveaway = order.items.find((it) => it.kind === "giveaway");
  const request = order.status === "pending_payment" ? order.items.find((it) => it.request) : undefined;
  const sp = await searchParams;
  const payError = typeof sp.pay_error === "string" ? sp.pay_error : null;
  const photos = await listInspectionPhotos(order.items.flatMap((it) => (it.booking_id ? [it.booking_id] : [])));
  const cancelError = typeof sp.cancel_error === "string" ? sp.cancel_error : null;
  const quote = order.status === "confirmed" && !giveaway ? await getCancellationQuote(order.id, "customer") : null;
  const delivery = giveaway ? null : await orderDeliveryAddress(order.id);
  const [reviewState, convo, returns] = await Promise.all([reviewStateForOrder(order.id), getConversation(order.order_number),
    isSale && !giveaway ? saleReturnStatus(order.order_number) : Promise.resolve(null)]);
  if (convo) await markRead(convo.conversation.vendor_order_id);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href="/orders" className="underline">{fr ? "Vos commandes" : "Your orders"}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{fr ? `Commande ${order.order_number}` : `Order ${order.order_number}`}</h1>
        {order.status !== "pending_payment" ? <Link href={`/invoice/${order.order_number}`} className="w-fit text-sm font-semibold text-rent underline">{fr ? "Voir la facture" : "View invoice"}</Link> : null}
        <span className={`w-fit rounded-full px-3 py-1 text-sm ${s?.tone ?? ""}`}>{s ? (fr ? s.fr : s.en) : order.status}</span>
      </header>

      {order.is_sandbox ? (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{fr ? "Commande de test : aucun argent réel." : "Test order: no real money was charged."}</p>
      ) : null}
      {request?.booking_status === "requested" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-sky-50 p-4">
          <p className="text-sky-900">{fr
            ? "Demande envoyée. Le vendeur a 24 heures pour l'accepter; vos dates sont retenues d'ici là. Rien n'est payé pour l'instant."
            : "Request sent. The vendor has 24 hours to accept it, and your dates are held until then. Nothing has been charged."}</p>
          <form action={cancelRequestAction}>
            <input type="hidden" name="order" value={order.order_number} />
            <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
              {fr ? "Annuler la demande" : "Cancel request"}
            </button>
          </form>
        </div>
      ) : null}
      {request?.booking_status === "pending_payment" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 p-4">
          <p className="text-emerald-900">{fr
            ? "Le vendeur a accepté! Payez dans les 24 heures pour confirmer, sinon les dates seront libérées."
            : "The vendor accepted! Pay within 24 hours to confirm, or the dates are released."}</p>
          {payError ? <p role="alert" className="text-sm text-red-700">{fr ? "Le paiement n'a pas pu démarrer. Réessayez." : "Payment couldn't start. Please try again."}</p> : null}
          <div className="flex flex-wrap gap-3">
            <form action={payRequestAction}>
              <input type="hidden" name="order" value={order.order_number} />
              <button type="submit" className={buttonClass}>{fr ? `Payer ${money(order.total_charged_cents)}` : `Pay ${money(order.total_charged_cents)}`}</button>
            </form>
            <form action={cancelRequestAction}>
              <input type="hidden" name="order" value={order.order_number} />
              <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
                {fr ? "Annuler" : "Cancel"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
      {order.status === "pending_payment" && !request ? (
        <p className="text-zinc-700">{fr ? "Nous attendons la confirmation de Stripe. Actualisez dans un instant." : "We're waiting for Stripe to confirm your payment. Refresh in a moment."}</p>
      ) : null}
      {giveaway && order.status === "confirmed" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 p-4">
          <p className="text-emerald-900">{fr
            ? "C'est à vous, gratuitement. Le propriétaire vous contactera pour la prise en charge. Si vous ne pouvez plus venir, libérez-le pour quelqu'un d'autre."
            : "It's yours, free. The owner will be in touch about pick-up. If you can't make it, release it for someone else."}</p>
          {giveaway.fulfilment_id ? (
            <form action={cancelClaimAction}>
              <input type="hidden" name="order" value={order.order_number} />
              <input type="hidden" name="fulfilmentId" value={giveaway.fulfilment_id} />
              <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
                {fr ? "Je ne viendrai pas : libérer" : "I can't make it: release it"}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
      {order.status === "confirmed" && !giveaway ? (
        <p className="text-zinc-700">{delivery
          ? (fr ? `C'est ${isSale ? "payé" : "réservé"}. Le vendeur vous contactera pour l'heure de livraison.` : `You're ${isSale ? "all paid" : "booked"}. The vendor will be in touch about the delivery time.`)
          : isSale
          ? (fr ? "C'est payé. Le vendeur vous contactera pour la prise en charge." : "It's paid. The vendor will be in touch about pick-up.")
          : (fr ? "C'est réservé. Le vendeur vous contactera pour la prise en charge." : "You're booked. The vendor will be in touch about pick-up.")}</p>
      ) : null}
      {delivery ? (
        <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
          <span className="font-medium">{fr ? (isSale ? "Livraison à : " : "Livraison et reprise à : ") : (isSale ? "Delivery to: " : "Drop-off and collection at: ")}</span>
          {`${delivery.line1}${delivery.line2 ? `, ${delivery.line2}` : ""}, ${delivery.city} ${delivery.postal_code}`}
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {order.items.map((it, i) => (
          <li key={i} className="rounded-xl border border-zinc-200 p-4">
            <Link href={`/l/${it.share_code}`} className="font-medium text-zinc-900 underline">{it.title}</Link>
            {it.kind === "giveaway" ? <span className="ml-2 text-sm text-emerald-800">{fr ? "Gratuit (à donner)" : "Free giveaway"}</span> : null}
            {it.kind === "sale" ? (
              <span className="ml-2 text-sm text-zinc-600">{fr ? `Achat${it.quantity > 1 ? ` × ${it.quantity}` : ""}` : `Purchase${it.quantity > 1 ? ` × ${it.quantity}` : ""}`}</span>
            ) : null}
            <p className="text-sm text-zinc-600">{it.vendor_name}</p>
            {it.starts_at ? (
              <p className="mt-1 text-sm text-zinc-700">
                {delivery ? (fr ? "Livraison" : "Delivery") : fr ? "Prise en charge" : "Pick up"}: {localDay(it.starts_at, user.locale)} · {fr ? "Retour" : "Return"}: {localDay(it.ends_at, user.locale)}
              </p>
            ) : null}
            {it.kind !== "rental" ? (
              <p className="mt-1 text-sm text-zinc-700">{it.sale_status === "completed"
                ? (delivery ? (fr ? "Livré." : "Delivered.") : fr ? "Récupéré." : "Picked up.")
                : delivery ? (fr ? "Le vendeur vous le livre." : "The vendor delivers it to you.")
                : (fr ? "À récupérer chez le vendeur." : "Pick up from the vendor.")}</p>
            ) : null}
            {it.booking_id ? <RenterPhotos bookingId={it.booking_id} status={it.booking_status} set={photos.get(it.booking_id)} fr={fr} /> : null}
          </li>
        ))}
      </ul>

      {giveaway ? null : <dl className="grid max-w-sm grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-600">{fr ? "Sous-total" : "Subtotal"}</dt><dd className="text-right tabular-nums">{money(order.subtotal_cents - (delivery?.fee_cents ?? 0))}</dd>
        {delivery ? (<><dt className="text-zinc-600">{fr ? "Livraison" : "Delivery"}</dt><dd className="text-right tabular-nums">{money(delivery.fee_cents)}</dd></>) : null}
        {order.fees_cents ? (<><dt className="text-zinc-600">{fr ? "Frais de service" : "Service fee"}</dt><dd className="text-right tabular-nums">{money(order.fees_cents)}</dd></>) : null}
        {order.tax_cents ? (<><dt className="text-zinc-600">{fr ? "TVH" : "HST"}</dt><dd className="text-right tabular-nums">{money(order.tax_cents)}</dd></>) : null}
        <dt className="font-medium text-zinc-900">{fr ? "Payé" : "Paid"}</dt><dd className="text-right font-medium tabular-nums">{money(order.total_charged_cents)}</dd>
        {order.deposit_hold_cents ? (<>
          <dt className="text-zinc-600">{fr ? "Dépôt remboursable (retenue sur carte avant la prise en charge, pas une assurance)" : "Refundable deposit (card hold before pick-up, not insurance)"}</dt>
          <dd className="text-right tabular-nums">{money(order.deposit_hold_cents)}</dd>
        </>) : null}
      </dl>}
      {quote?.allowed ? (
        <details className="rounded-xl border border-zinc-200 p-4">
          <summary className="cursor-pointer font-medium text-zinc-900">{isRental ? (fr ? "Annuler la réservation" : "Cancel booking") : (fr ? "Annuler l'achat" : "Cancel purchase")}</summary>
          <div className="mt-3 flex flex-col gap-3 text-sm">
            <p className="text-zinc-700">{quote.rule === "late_half"
              ? (fr ? `La prise en charge est proche (délai d'annulation de la boutique dépassé) : vous serez remboursé de 50 %, soit ${money(quote.refundCents)}.`
                    : `Pick-up is inside the store's cancellation window, so you get a 50% refund: ${money(quote.refundCents)}.`)
              : (fr ? `Remboursement complet : ${money(quote.refundCents)}.` : `Full refund: ${money(quote.refundCents)}.`)}</p>
            <p className="text-xs text-zinc-500">{fr
              ? "Règle : remboursement complet jusqu'au délai fixé par la boutique (24 à 72 heures avant la prise en charge, 48 par défaut), 50 % ensuite, aucune annulation après la prise en charge."
              : "Rule: full refund up to the store's cutoff (24 to 72 hours before pick-up, 48 by default), 50% after that, no cancellation once picked up."}</p>
            <form action={cancelOrderAction} className="flex flex-col gap-2">
              <input type="hidden" name="order" value={order.order_number} />
              <label className="flex flex-col gap-1">{fr ? "Raison (facultatif)" : "Reason (optional)"}
                <input name="reason" maxLength={500} className="rounded-lg border border-zinc-300 px-3 py-2" />
              </label>
              <button type="submit" className="w-fit rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800">
                {fr ? `Annuler et rembourser ${money(quote.refundCents)}` : `Cancel and refund ${money(quote.refundCents)}`}
              </button>
            </form>
          </div>
        </details>
      ) : null}
      {returns ? <ReturnBox orderNumber={order.order_number} status={returns} notice={typeof sp.return === "string" ? sp.return : undefined} fr={fr} locale={user.locale} /> : null}
      {convo ? <OrderConversation conversation={convo.conversation} messages={convo.messages} fr={fr} /> : null}
      {reviewState.canReview || reviewState.review ? (
        <section aria-labelledby="review" className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
          <h2 id="review" className="font-semibold text-zinc-900">{fr ? "Votre avis" : "Your review"}</h2>
          {reviewState.review ? (<>
            <p><span aria-hidden className="text-amber-500">{stars(reviewState.review.rating)}</span>
              <span className="sr-only">{fr ? `${reviewState.review.rating} sur 5` : `${reviewState.review.rating} out of 5`}</span></p>
            {reviewState.review.body ? <p className="whitespace-pre-line text-sm text-zinc-700">{reviewState.review.body}</p> : null}
            {reviewState.review.status === "hidden" ? <p className="text-xs text-zinc-500">{fr ? "Masqué par notre équipe (règles des avis)." : "Hidden by our team (review rules)."}</p> : null}
            {reviewState.review.vendor_reply ? <p className="rounded bg-zinc-50 p-2 text-sm text-zinc-700">{fr ? "Réponse de la boutique : " : "Store's reply: "}{reviewState.review.vendor_reply}</p> : null}
          </>) : <ReviewForm orderNumber={order.order_number} storeName={order.items[0]?.vendor_name ?? ""} fr={fr} />}
        </section>
      ) : null}
      {cancelError ? <p role="alert" className="text-sm text-red-700">{fr ? "L'annulation n'a pas pu se faire. Réessayez ou contactez-nous." : "We couldn't cancel this order. Please try again or contact us."}</p> : null}
      <p className="text-xs text-zinc-500">{isRental
        ? (fr ? "Cette location n'est pas assurée." : "This rental is not insured.")
        : giveaway
          ? (fr ? "Les articles donnés sont remis tels quels, sans garantie ni assurance." : "Giveaways are handed over as-is, with no warranty or insurance.")
          : (fr ? "Cet achat n'est pas assuré par la plateforme." : "This purchase is not insured by the platform.")}</p>
    </div>
  );
}

export default function OrderPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><OrderView params={props.params} searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
