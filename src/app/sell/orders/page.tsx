import Link from "next/link";
import { getStoreChecklists, type Checklists } from "@/modules/booking/store-terms";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { canHandleBookings, listBookingRequests, listVendorBookings, type BookingRequest, type VendorBooking } from "@/modules/booking/handover";
import { expireStaleRequests } from "@/modules/booking/orders";
import { listInspectionPhotos, type InspectionSet } from "@/modules/booking/inspections";
import { InspectionUploader } from "@/components/inspection-uploader";
import { InspectionGallery } from "@/components/inspection-gallery";
import { listVendorSales, type VendorSale } from "@/modules/booking/sales";
import { formatCad } from "@/modules/sharing/format";
import { getActiveStore } from "@/modules/vendors/service";
import { orderDeliveryAddress } from "@/modules/booking/delivery";
import { rateCustomerAction, storeRefundAction, uploadInspectionPhoto, checkInAction, handOverAction, releaseGiveawayAction, respondRequestAction, salePickupAction, vendorCancelAction } from "./actions";
import { ERROR_NOTICES, NOTICES, NOTICES_FR } from "./notices";
import { translator } from "@/lib/i18n";
import { storeRatingsByOrder } from "@/modules/trust/customer-ratings";
import { storeOrderRefunds, storeRefundable, type StoreOrderRefund, type StoreRefundable } from "@/modules/booking/store-refunds";
import { stars } from "@/modules/reviews/schema";
import type { Locale } from "@/modules/sharing/format";
import { unreadByOrder } from "@/modules/messages/messages";
import { customerPassports } from "@/modules/trust/track-record";
import { passportSummary, type CustomerPassport } from "@/modules/trust/track-record-format";
import { LoadingText } from "@/components/loading-text";
import { localTitle } from "@/lib/page-title";

/** Who the customer is, as far as the platform knows: checks (never documents) and past orders. */
function CustomerLine({ p, fr }: { p?: CustomerPassport; fr: boolean }) {
  if (!p) return null;
  const s = passportSummary(p, fr);
  return (
    <div className="rounded-lg bg-zinc-50 p-2 text-sm text-zinc-700">
      <p><span className="font-medium text-zinc-900">{p.customer_name ?? (fr ? "Client" : "Customer")}</span> · {s.checks}</p>
      <p className="text-zinc-600">{s.history}</p>
      {s.flags.length ? <p className="text-amber-800">{s.flags.join(" · ")}</p> : null}
    </div>
  );
}

/** After a completed order: the store rates the customer once (other stores see the average). */
function RateCustomer({ store, order, rated, fr }: { store: string; order: string; rated?: number; fr: boolean }) {
  const t = translator(fr);
  if (rated) return <p className="text-sm text-zinc-600">{t("You rated this customer", "Vous avez noté ce client")} <span className="text-amber-500">{stars(rated)}</span></p>;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-emerald-800">{t("Rate this customer", "Noter ce client")}</summary>
      <form action={rateCustomerAction} className="mt-2 flex flex-col gap-2">
        <input type="hidden" name="store" value={store} />
        <input type="hidden" name="order" value={order} />
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">{t("Rating", "Note")}</legend>
          {[5, 4, 3, 2, 1].map((n) => (
            <label key={n} className="flex items-center gap-1"><input type="radio" name="rating" value={n} required /> {"★".repeat(n)}</label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1">{t("Note (optional, seen by the customer and our team)", "Note (facultative, vue par le client et notre équipe)")}
          <input name="note" maxLength={500} className={inputClass} />
        </label>
        <p className="text-xs text-zinc-500">{t("Other stores see only the average. You can rate each order once, within 60 days. Ratings never block anyone on their own.",
          "Les autres boutiques voient seulement la moyenne. Vous pouvez noter chaque commande une fois, dans les 60 jours. Une note ne bloque jamais personne à elle seule.")}</p>
        <button type="submit" className={`${buttonClass} w-fit`}>{t("Save rating", "Enregistrer la note")}</button>
      </form>
    </details>
  );
}

/** Money back to the customer on this order, and what came off the store's payout. */
function RefundLine({ r, locale }: { r?: StoreOrderRefund; locale: Locale }) {
  if (!r) return null;
  const t = translator(locale);
  const money = (c: number) => formatCad(c, locale);
  return (
    <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950">
      {t(`Customer refunded ${money(r.refunded_cents)}`, `Client remboursé de ${money(r.refunded_cents)}`)}
      {r.reversed_cents > 0
        ? t(` · ${money(r.reversed_cents)} taken back from your payout`, ` · ${money(r.reversed_cents)} repris sur votre versement`)
        : t(" · nothing taken back from your payouts", " · rien n'a été repris sur vos versements")}
    </p>
  );
}

function MessagesLink({ order, unread, fr }: { order: string; unread?: number; fr: boolean }) {
  const t = translator(fr);
  return (
    <Link href={`/sell/messages/${order}`} className="text-emerald-800 underline">
      {unread ? t(`Messages (${unread} new)`, `Messages (${unread} nouveau${unread > 1 ? "x" : ""})`) : "Messages"}
    </Link>
  );
}

export const generateMetadata = localTitle("Orders", "Commandes");

type SP = Promise<{ store?: string; notice?: string }>;

const STATUS: Record<string, [string, string]> = {
  confirmed: ["Waiting for pick-up", "En attente de cueillette"], active: ["Out on rent", "En location"], returned: ["Returned", "Retourné"],
  completed: ["Completed", "Terminé"], disputed: ["Problem reported", "Problème signalé"], cancelled: ["Cancelled", "Annulé"],
};

function day(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { timeZone: "America/Moncton", weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}

/** Where to deliver (read through the database's access check). */
async function DeliveryLine({ delivery, rental, locale }: { delivery: { orderId: string; feeCents: number } | null; rental: boolean; locale: Locale }) {
  if (!delivery) return null;
  const t = translator(locale);
  const a = await orderDeliveryAddress(delivery.orderId);
  return (
    <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-950">
      <span className="font-medium">{rental ? t("Deliver and collect at: ", "Livrer et reprendre à : ") : t("Deliver to: ", "Livrer à : ")}</span>
      {a ? `${a.line1}${a.line2 ? `, ${a.line2}` : ""}, ${a.city} ${a.postal_code}` : t("address on the order", "adresse sur la commande")}
      {t(` · delivery fee ${formatCad(delivery.feeCents, locale)} (yours, included below)`, ` · frais de livraison ${formatCad(delivery.feeCents, locale)} (à vous, inclus ci-dessous)`)}
    </p>
  );
}

function DepositLine({ b, locale }: { b: VendorBooking; locale: Locale }) {
  if (!b.deposit) return null;
  const fr = locale === "fr-CA";
  const label: Record<string, string> = fr
    ? { pending: "retenu à la cueillette", authorized: "retenu", released: "libéré", failed: "retenue refusée", captured: "encaissé" }
    : { pending: "held at pick-up", authorized: "on hold", released: "released", failed: "hold declined", captured: "captured" };
  return <span>{fr ? "Dépôt" : "Deposit"} {formatCad(b.deposit.amount_cents, locale)} {label[b.deposit.status] ?? b.deposit.status}</span>;
}

function RefundForm({ r, store, locale }: { r?: StoreRefundable; store: string; locale: Locale }) {
  if (!r || r.refundable_cents <= 0) return null;
  const t = translator(locale);
  const max = formatCad(r.refundable_cents, locale);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-zinc-600 underline">{t("Refund the customer", "Rembourser le client")}</summary>
      <form action={storeRefundAction} className="mt-2 flex flex-col gap-2 rounded-lg bg-zinc-50 p-3">
        <input type="hidden" name="store" value={store} />
        <input type="hidden" name="order" value={r.order_number} />
        <p className="text-zinc-700">{r.store_paid
          ? t(`Up to ${max}. You've already been paid for this order, so your share comes back off that payout.`, `Jusqu'à ${max}. Cette commande vous a déjà été payée : votre part sera reprise sur ce versement.`)
          : t(`Up to ${max}. Your share comes off what this order will pay you.`, `Jusqu'à ${max}. Votre part est déduite de ce que cette commande vous rapportera.`)}</p>
        <label className="flex flex-col gap-1">
          <span>{t("Amount (CAD, tax included)", "Montant ($ CA, taxes incluses)")}</span>
          <input name="amount" required inputMode="decimal" placeholder={(r.refundable_cents / 100).toFixed(2)} className={`${inputClass} max-w-40`} />
        </label>
        <label className="flex flex-col gap-1">
          <span>{t("Reason (the customer sees it)", "Raison (le client la voit)")}</span>
          <input name="reason" required maxLength={400} className={inputClass} />
        </label>
        <div><button type="submit" className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium">{t("Send refund", "Envoyer le remboursement")}</button></div>
        <p className="text-xs text-zinc-500">{t("Refunds go back to the customer's card and can't be undone.", "Le remboursement retourne sur la carte du client et ne peut pas être annulé.")}</p>
      </form>
    </details>
  );
}

function BookingCard({ b, store, canAct, photos, unread, passport, locale, rated, canRate, refund, refundable, checklists }: { b: VendorBooking; store: string; canAct: boolean; photos?: InspectionSet; unread?: number; passport?: CustomerPassport; locale: Locale; rated?: number; canRate?: boolean; refund?: StoreOrderRefund; refundable?: StoreRefundable; checklists?: Checklists }) {
  const fr = locale === "fr-CA";
  const t = translator(locale);
  const ours = (k: "customer_receipt" | "return") => (photos?.[k] ?? []).filter((p) => p.takenBy === "store").map((p) => p.url);
  const pickupUrls = ours("customer_receipt");
  const returnUrls = ours("return");
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{b.title}</span>
        <span className="text-sm text-zinc-600">{STATUS[b.booking_status]?.[fr ? 1 : 0] ?? b.booking_status}</span>
      </div>
      <p className="text-sm text-zinc-700">{day(b.starts_at, locale)} {t("to", "au")} {day(b.ends_at, locale)} · {t("Order", "Commande")} {b.order_number} · <MessagesLink order={b.order_number} unread={unread} fr={fr} /> · <Link href={`/invoice/${b.order_number}`} className="underline">{t("Invoice", "Facture")}</Link></p>
      <CustomerLine p={passport} fr={fr} />
      <DeliveryLine delivery={b.delivery} rental locale={locale} />
      <p className="flex flex-wrap gap-x-4 text-sm text-zinc-600">
        <span>{t(`You receive ${formatCad(b.subtotal_cents - b.commission_cents, locale)} after return`, `Vous recevez ${formatCad(b.subtotal_cents - b.commission_cents, locale)} après le retour`)}</span>
        <DepositLine b={b} locale={locale} />
      </p>
      <RefundLine r={refund} locale={locale} />
      <RefundForm r={refundable} store={store} locale={locale} />
      <InspectionGallery set={photos} fr={fr} only={canAct ? "renter" : undefined} />
      {canRate && ["returned", "completed", "disputed"].includes(b.booking_status) ? <RateCustomer store={store} order={b.order_number} rated={rated} fr={fr} /> : null}
      {canAct && (b.booking_status === "confirmed" || b.booking_status === "active") ? (
        <InspectionUploader bookingId={b.booking_id} stage="customer_receipt" initial={pickupUrls} fr={fr} upload={uploadInspectionPhoto}
          label={b.booking_status === "confirmed" ? t("Condition at pick-up: take photos before handing it over", "État à la cueillette : prenez des photos avant de le remettre") : t("Condition at pick-up", "État à la cueillette")} />
      ) : null}
      {canAct && (b.booking_status === "active" || b.booking_status === "returned" || b.booking_status === "disputed") ? (
        <InspectionUploader bookingId={b.booking_id} stage="return" initial={returnUrls} fr={fr} upload={uploadInspectionPhoto}
          label={b.booking_status === "active" ? t("Condition at return: take photos when it comes back", "État au retour : prenez des photos à son retour") : t("Condition at return", "État au retour")} />
      ) : null}
      {canAct && b.booking_status === "confirmed" ? (
        <form action={handOverAction} className="flex flex-col gap-2">
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={b.booking_id} />
          {checklists?.pickup.length ? (
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="font-medium text-zinc-900">{t("Before handing over", "Avant de remettre")}</legend>
              {checklists.pickup.map((item, i) => <label key={i} className="flex items-center gap-2"><input type="checkbox" name={`check_${i}`} required /> {item}</label>)}
            </fieldset>
          ) : null}
          <button type="submit" className={buttonClass}>{b.deposit ? t("Hold deposit and hand over", "Retenir le dépôt et remettre") : b.delivery ? t("Mark as delivered", "Marquer comme livré") : t("Mark as picked up", "Marquer comme récupéré")}</button>
        </form>
      ) : null}
      {canAct && b.booking_status === "confirmed" ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-600">{t("Can't do this booking?", "Impossible d'honorer cette réservation?")}</summary>
          <form action={vendorCancelAction} className="mt-2 flex flex-col gap-2">
            <input type="hidden" name="store" value={store} />
            <input type="hidden" name="bookingId" value={b.booking_id} />
            <p className="text-zinc-600">{t("Cancelling gives the renter a full refund. Frequent cancellations hurt your store's standing.", "L'annulation rembourse entièrement le locataire. Des annulations fréquentes nuisent à la réputation de votre boutique.")}</p>
            <label className="flex flex-col gap-1">{t("Reason for the renter", "Raison pour le locataire")}
              <input name="reason" required maxLength={500} className={inputClass} />
            </label>
            <button type="submit" className="w-fit rounded-lg border border-red-300 bg-white px-4 py-2 font-medium text-red-800 hover:bg-red-50">{t("Cancel booking and refund", "Annuler et rembourser")}</button>
          </form>
        </details>
      ) : null}
      {canAct && b.booking_status === "active" ? (
        <form action={checkInAction} className="flex flex-col gap-2">
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={b.booking_id} />
          {checklists?.return.length ? (
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="font-medium text-zinc-900">{t("Return checklist", "Liste au retour")}</legend>
              {checklists.return.map((item, i) => <label key={i} className="flex items-center gap-2"><input type="checkbox" name={`check_${i}`} /> {item}</label>)}
            </fieldset>
          ) : null}
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="font-medium text-zinc-900">{t("Item returned", "Article retourné")}</legend>
            <label className="flex items-center gap-2"><input type="radio" name="condition" value="ok" defaultChecked /> {t("In good condition", "En bon état")}</label>
            <label className="flex items-center gap-2"><input type="radio" name="condition" value="problem" /> {t("There's a problem (damage, missing parts)", "Il y a un problème (dommage, pièces manquantes)")}</label>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">{t("What happened? (only if there's a problem)", "Que s'est-il passé? (seulement s'il y a un problème)")}
            <textarea name="note" rows={2} maxLength={1000} className={inputClass} />
          </label>
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Record return", "Enregistrer le retour")}</button>
        </form>
      ) : null}
    </li>
  );
}

function RequestCard({ r, store, canAct, unread, passport, locale }: { r: BookingRequest; store: string; canAct: boolean; unread?: number; passport?: CustomerPassport; locale: Locale }) {
  const fr = locale === "fr-CA";
  const t = translator(locale);
  const due = new Date(Date.parse(r.requested_at) + 24 * 3_600_000);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{r.title}</span>
        <span className="text-sm text-sky-900">{t("Answer by", "Répondre avant")} {new Intl.DateTimeFormat(locale, { timeZone: "America/Moncton", weekday: "short", hour: "numeric", minute: "2-digit" }).format(due)}</span>
      </div>
      <p className="text-sm text-zinc-700">{day(r.starts_at, locale)} {t("to", "au")} {day(r.ends_at, locale)} · {t("Order", "Commande")} {r.order_number} · <MessagesLink order={r.order_number} unread={unread} fr={fr} /></p>
      <CustomerLine p={passport} fr={fr} />
      <p className="text-sm text-zinc-600">{t(`You'd receive ${formatCad(r.subtotal_cents - r.commission_cents, locale)} after return`, `Vous recevriez ${formatCad(r.subtotal_cents - r.commission_cents, locale)} après le retour`)}</p>
      {canAct ? (
        <form action={respondRequestAction} className="flex flex-col gap-2">
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={r.booking_id} />
          <label className="flex flex-col gap-1 text-sm">{t("Note to the renter (optional)", "Note au locataire (facultatif)")}
            <input name="note" maxLength={500} className={inputClass} />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" name="answer" value="approve" className={buttonClass}>{t("Accept", "Accepter")}</button>
            <button type="submit" name="answer" value="decline"
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">{t("Decline", "Refuser")}</button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

const SALE_STATUS: Record<string, [string, string]> = {
  confirmed: ["Paid, waiting for pick-up", "Payé, en attente de cueillette"], completed: ["Picked up", "Récupéré"], cancelled: ["Cancelled", "Annulé"],
};

function SaleCard({ s, store, canAct, unread, passport, locale, rated, canRate, refund, refundable }: { s: VendorSale; store: string; canAct: boolean; unread?: number; passport?: CustomerPassport; locale: Locale; rated?: number; canRate?: boolean; refund?: StoreOrderRefund; refundable?: StoreRefundable }) {
  const fr = locale === "fr-CA";
  const t = translator(locale);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{s.title}{s.quantity > 1 ? ` × ${s.quantity}` : ""}</span>
        <span className="text-sm text-zinc-600">{SALE_STATUS[s.sale_status]?.[fr ? 1 : 0] ?? s.sale_status}</span>
      </div>
      <p className="text-sm text-zinc-700">{s.giveaway ? t("Claimed", "Réclamé le") : t("Sold", "Vendu le")} {day(s.ordered_at, locale)} · {t("Order", "Commande")} {s.order_number} · <MessagesLink order={s.order_number} unread={unread} fr={fr} /> · <Link href={`/invoice/${s.order_number}`} className="underline">{t("Invoice", "Facture")}</Link></p>
      <CustomerLine p={passport} fr={fr} />
      <DeliveryLine delivery={s.delivery} rental={false} locale={locale} />
      <RefundLine r={refund} locale={locale} />
      <RefundForm r={refundable} store={store} locale={locale} />
      {canRate && s.sale_status === "completed" ? <RateCustomer store={store} order={s.order_number} rated={rated} fr={fr} /> : null}
      <p className="text-sm text-zinc-600">{s.giveaway
        ? t("Free giveaway: no payment, no commission.", "Don gratuit : aucun paiement, aucune commission.")
        : t(`You receive ${formatCad(s.subtotal_cents - s.commission_cents, locale)} after pick-up`, `Vous recevez ${formatCad(s.subtotal_cents - s.commission_cents, locale)} après la cueillette`)}</p>
      {canAct && s.sale_status === "confirmed" ? (
        <div className="flex flex-wrap gap-3">
          <form action={salePickupAction}>
            <input type="hidden" name="store" value={store} />
            <input type="hidden" name="fulfilmentId" value={s.fulfilment_id} />
            <button type="submit" className={buttonClass}>{s.delivery ? t("Delivered to the customer", "Livré au client") : t("Customer picked it up", "Le client l'a récupéré")}</button>
          </form>
          {s.giveaway ? (
            <form action={releaseGiveawayAction}>
              <input type="hidden" name="store" value={store} />
              <input type="hidden" name="fulfilmentId" value={s.fulfilment_id} />
              <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
                {t("Didn't show up: release it", "Absent : libérer l'article")}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

async function Bookings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/orders");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  await expireStaleRequests();
  const [bookings, sales, requests, unread, ratings, checklists] = await Promise.all([listVendorBookings(store.id), listVendorSales(store.id), listBookingRequests(store.id), unreadByOrder(store.id), storeRatingsByOrder(store.id), getStoreChecklists(store.id)]);
  const orderNumbers = [...bookings, ...sales].map((x) => x.order_number);
  const [passports, refunds, refundables] = await Promise.all([
    customerPassports(store.id, [...bookings, ...sales, ...requests].map((x) => x.order_number)),
    storeOrderRefunds(store.id, orderNumbers),
    store.role === "owner" ? storeRefundable(store.id, orderNumbers) : Promise.resolve(new Map<string, StoreRefundable>()),
  ]);
  const photos = await listInspectionPhotos(bookings.filter((b) => b.booking_status !== "cancelled").map((b) => b.booking_id));
  const openSales = sales.filter((x) => x.sale_status === "confirmed");
  const pastSales = sales.filter((x) => x.sale_status !== "confirmed");
  const canAct = canHandleBookings(store.role);
  const upcoming = bookings.filter((b) => ["confirmed", "active", "returned", "disputed"].includes(b.booking_status));
  const past = bookings.filter((b) => !upcoming.includes(b));
  const locale = user.locale;
  const fr = locale === "fr-CA";
  const t = translator(locale);
  const noticeText = notice && notice in NOTICES ? (fr ? NOTICES_FR : NOTICES)[notice as keyof typeof NOTICES] : null;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Orders", "Commandes")}</h1>
      </header>
      {noticeText ? (
        <p role={ERROR_NOTICES.has(notice!) ? "alert" : "status"}
          className={`rounded-lg px-4 py-3 ${ERROR_NOTICES.has(notice!) ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{noticeText}</p>
      ) : null}
      {requests.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900">{t("Booking requests", "Demandes de réservation")}</h2>
          <p className="text-sm text-zinc-600">{t("Answer within 24 hours or the request lapses. Once you accept, the renter has 24 hours to pay; the dates stay held meanwhile.", "Répondez dans les 24 heures, sinon la demande expire. Une fois acceptée, le locataire a 24 heures pour payer; les dates restent réservées entre-temps.")}</p>
          <ul className="flex flex-col gap-3">{requests.map((r) => <RequestCard key={r.booking_id} r={r} store={store.id} canAct={canAct} unread={unread.get(r.order_number)} passport={passports.get(r.order_number)} locale={locale} />)}</ul>
        </section>
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-zinc-900">{t("Sales and giveaways to hand over", "Ventes et dons à remettre")}</h2>
        <p className="text-sm text-zinc-600">
          {t("When the customer collects their item, press \"Customer picked it up\". We take it off your stock and, for sales, send your share (after the 10% commission) to your payout account. If someone who claimed a giveaway doesn't come, release it so someone else can claim it.",
            "Quand le client vient chercher son article, appuyez sur « Le client l'a récupéré ». Nous le retirons de votre stock et, pour les ventes, versons votre part (après la commission de 10 %) dans votre compte de versement. Si la personne qui a réclamé un don ne vient pas, libérez-le pour que quelqu'un d'autre puisse le réclamer.")}
        </p>
        {openSales.length === 0 ? <p className="text-zinc-600">{t("Nothing waiting for pick-up.", "Rien en attente de cueillette.")}</p> : (
          <ul className="flex flex-col gap-3">{openSales.map((x) => <SaleCard key={x.fulfilment_id} s={x} store={store.id} canAct={canAct} unread={unread.get(x.order_number)} passport={passports.get(x.order_number)} locale={locale} rated={ratings.get(x.order_number)} canRate={canHandleBookings(store.role)} refund={refunds.get(x.order_number)} refundable={refundables.get(x.order_number)} />)}</ul>
        )}
      </section>
      <h2 className="text-lg font-semibold text-zinc-900">{t("Rentals", "Locations")}</h2>
      <p className="text-sm text-zinc-600">
        {t("At pick-up, we place the refundable deposit on the customer's card before you hand the item over. When it comes back in good condition, the deposit is released and your share (after the 10% commission) is sent to your payout account.",
          "À la cueillette, nous retenons le dépôt remboursable sur la carte du client avant que vous remettiez l'article. S'il revient en bon état, le dépôt est libéré et votre part (après la commission de 10 %) est versée dans votre compte de versement.")}
      </p>
      {upcoming.length === 0 ? <p className="text-zinc-600">{t("No current bookings.", "Aucune réservation en cours.")}</p> : (
        <ul className="flex flex-col gap-3">{upcoming.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={canAct} photos={photos.get(b.booking_id)} unread={unread.get(b.order_number)} passport={passports.get(b.order_number)} locale={locale} rated={ratings.get(b.order_number)} canRate={canHandleBookings(store.role)} refund={refunds.get(b.order_number)} refundable={refundables.get(b.order_number)} checklists={checklists} />)}</ul>
      )}
      {past.length || pastSales.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900">{t("Past", "Passées")}</h2>
          <ul className="flex flex-col gap-3">
            {past.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={false} photos={photos.get(b.booking_id)} unread={unread.get(b.order_number)} passport={passports.get(b.order_number)} locale={locale} rated={ratings.get(b.order_number)} canRate={canHandleBookings(store.role)} refund={refunds.get(b.order_number)} refundable={refundables.get(b.order_number)} />)}
            {pastSales.map((x) => <SaleCard key={x.fulfilment_id} s={x} store={store.id} canAct={false} unread={unread.get(x.order_number)} passport={passports.get(x.order_number)} locale={locale} rated={ratings.get(x.order_number)} canRate={canHandleBookings(store.role)} refund={refunds.get(x.order_number)} refundable={refundables.get(x.order_number)} />)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function BookingsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading orders…" fr="Chargement des commandes…" />}>
        <Bookings searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
