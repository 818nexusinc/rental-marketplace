import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { canHandleBookings, listBookingRequests, listVendorBookings, type BookingRequest, type VendorBooking } from "@/modules/booking/handover";
import { expireStaleRequests } from "@/modules/booking/orders";
import { listInspectionPhotos, type InspectionSet } from "@/modules/booking/inspections";
import { InspectionUploader } from "./inspection-uploader";
import { listVendorSales, type VendorSale } from "@/modules/booking/sales";
import { formatCad } from "@/modules/sharing/format";
import { getActiveStore } from "@/modules/vendors/service";
import { orderDeliveryAddress } from "@/modules/booking/delivery";
import { checkInAction, handOverAction, releaseGiveawayAction, respondRequestAction, salePickupAction, vendorCancelAction } from "./actions";
import { ERROR_NOTICES, NOTICES } from "./notices";
import { unreadByOrder } from "@/modules/messages/messages";
import { customerPassports } from "@/modules/trust/track-record";
import { passportSummary, type CustomerPassport } from "@/modules/trust/track-record-format";

/** Who the customer is, as far as the platform knows: checks (never documents) and past orders. */
function CustomerLine({ p }: { p?: CustomerPassport }) {
  if (!p) return null;
  const s = passportSummary(p);
  return (
    <div className="rounded-lg bg-zinc-50 p-2 text-sm text-zinc-700">
      <p><span className="font-medium text-zinc-900">{p.customer_name ?? "Customer"}</span> · {s.checks}</p>
      <p className="text-zinc-600">{s.history}</p>
      {s.flags.length ? <p className="text-amber-800">{s.flags.join(" · ")}</p> : null}
    </div>
  );
}

function MessagesLink({ order, unread }: { order: string; unread?: number }) {
  return (
    <Link href={`/sell/messages/${order}`} className="text-emerald-800 underline">
      {unread ? `Messages (${unread} new)` : "Messages"}
    </Link>
  );
}

export const metadata = { title: "Orders" };

type SP = Promise<{ store?: string; notice?: string }>;

const STATUS: Record<string, string> = {
  confirmed: "Waiting for pick-up", active: "Out on rent", returned: "Returned", completed: "Completed",
  disputed: "Problem reported", cancelled: "Cancelled",
};

function day(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}

/** Where to deliver (read through the database's access check). */
async function DeliveryLine({ delivery, rental }: { delivery: { orderId: string; feeCents: number } | null; rental: boolean }) {
  if (!delivery) return null;
  const a = await orderDeliveryAddress(delivery.orderId);
  return (
    <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-950">
      <span className="font-medium">{rental ? "Deliver and collect at: " : "Deliver to: "}</span>
      {a ? `${a.line1}${a.line2 ? `, ${a.line2}` : ""}, ${a.city} ${a.postal_code}` : "address on the order"}
      {` · delivery fee ${formatCad(delivery.feeCents, "en-CA")} (yours, included below)`}
    </p>
  );
}

function DepositLine({ b }: { b: VendorBooking }) {
  if (!b.deposit) return null;
  const label: Record<string, string> = { pending: "held at pick-up", authorized: "on hold", released: "released", failed: "hold declined", captured: "captured" };
  return <span>Deposit {formatCad(b.deposit.amount_cents, "en-CA")} {label[b.deposit.status] ?? b.deposit.status}</span>;
}

function BookingCard({ b, store, canAct, photos, unread, passport }: { b: VendorBooking; store: string; canAct: boolean; photos?: InspectionSet; unread?: number; passport?: CustomerPassport }) {
  const pickupUrls = (photos?.customer_receipt ?? []).map((p) => p.url);
  const returnUrls = (photos?.return ?? []).map((p) => p.url);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{b.title}</span>
        <span className="text-sm text-zinc-600">{STATUS[b.booking_status] ?? b.booking_status}</span>
      </div>
      <p className="text-sm text-zinc-700">{day(b.starts_at)} to {day(b.ends_at)} · Order {b.order_number} · <MessagesLink order={b.order_number} unread={unread} /></p>
      <CustomerLine p={passport} />
      <DeliveryLine delivery={b.delivery} rental />
      <p className="flex flex-wrap gap-x-4 text-sm text-zinc-600">
        <span>You receive {formatCad(b.subtotal_cents - b.commission_cents, "en-CA")} after return</span>
        <DepositLine b={b} />
      </p>
      {canAct && (b.booking_status === "confirmed" || b.booking_status === "active") ? (
        <InspectionUploader bookingId={b.booking_id} stage="customer_receipt" initial={pickupUrls}
          label={b.booking_status === "confirmed" ? "Condition at pick-up: take photos before handing it over" : "Condition at pick-up"} />
      ) : null}
      {canAct && (b.booking_status === "active" || b.booking_status === "returned" || b.booking_status === "disputed") ? (
        <InspectionUploader bookingId={b.booking_id} stage="return" initial={returnUrls}
          label={b.booking_status === "active" ? "Condition at return: take photos when it comes back" : "Condition at return"} />
      ) : null}
      {canAct && b.booking_status === "confirmed" ? (
        <form action={handOverAction}>
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={b.booking_id} />
          <button type="submit" className={buttonClass}>{b.deposit ? "Hold deposit and hand over" : b.delivery ? "Mark as delivered" : "Mark as picked up"}</button>
        </form>
      ) : null}
      {canAct && b.booking_status === "confirmed" ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-600">Can&apos;t do this booking?</summary>
          <form action={vendorCancelAction} className="mt-2 flex flex-col gap-2">
            <input type="hidden" name="store" value={store} />
            <input type="hidden" name="bookingId" value={b.booking_id} />
            <p className="text-zinc-600">Cancelling gives the renter a full refund. Frequent cancellations hurt your store&apos;s standing.</p>
            <label className="flex flex-col gap-1">Reason for the renter
              <input name="reason" required maxLength={500} className={inputClass} />
            </label>
            <button type="submit" className="w-fit rounded-lg border border-red-300 bg-white px-4 py-2 font-medium text-red-800 hover:bg-red-50">Cancel booking and refund</button>
          </form>
        </details>
      ) : null}
      {canAct && b.booking_status === "active" ? (
        <form action={checkInAction} className="flex flex-col gap-2">
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={b.booking_id} />
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="font-medium text-zinc-900">Item returned</legend>
            <label className="flex items-center gap-2"><input type="radio" name="condition" value="ok" defaultChecked /> In good condition</label>
            <label className="flex items-center gap-2"><input type="radio" name="condition" value="problem" /> There&apos;s a problem (damage, missing parts)</label>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">What happened? (only if there&apos;s a problem)
            <textarea name="note" rows={2} maxLength={1000} className={inputClass} />
          </label>
          <button type="submit" className={`${buttonClass} w-fit`}>Record return</button>
        </form>
      ) : null}
    </li>
  );
}

function RequestCard({ r, store, canAct, unread, passport }: { r: BookingRequest; store: string; canAct: boolean; unread?: number; passport?: CustomerPassport }) {
  const due = new Date(Date.parse(r.requested_at) + 24 * 3_600_000);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{r.title}</span>
        <span className="text-sm text-sky-900">Answer by {new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", weekday: "short", hour: "numeric", minute: "2-digit" }).format(due)}</span>
      </div>
      <p className="text-sm text-zinc-700">{day(r.starts_at)} to {day(r.ends_at)} · Order {r.order_number} · <MessagesLink order={r.order_number} unread={unread} /></p>
      <CustomerLine p={passport} />
      <p className="text-sm text-zinc-600">You&apos;d receive {formatCad(r.subtotal_cents - r.commission_cents, "en-CA")} after return</p>
      {canAct ? (
        <form action={respondRequestAction} className="flex flex-col gap-2">
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={r.booking_id} />
          <label className="flex flex-col gap-1 text-sm">Note to the renter (optional)
            <input name="note" maxLength={500} className={inputClass} />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" name="answer" value="approve" className={buttonClass}>Accept</button>
            <button type="submit" name="answer" value="decline"
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">Decline</button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

const SALE_STATUS: Record<string, string> = { confirmed: "Paid, waiting for pick-up", completed: "Picked up", cancelled: "Cancelled" };

function SaleCard({ s, store, canAct, unread, passport }: { s: VendorSale; store: string; canAct: boolean; unread?: number; passport?: CustomerPassport }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{s.title}{s.quantity > 1 ? ` × ${s.quantity}` : ""}</span>
        <span className="text-sm text-zinc-600">{SALE_STATUS[s.sale_status] ?? s.sale_status}</span>
      </div>
      <p className="text-sm text-zinc-700">{s.giveaway ? "Claimed" : "Sold"} {day(s.ordered_at)} · Order {s.order_number} · <MessagesLink order={s.order_number} unread={unread} /></p>
      <CustomerLine p={passport} />
      <DeliveryLine delivery={s.delivery} rental={false} />
      <p className="text-sm text-zinc-600">{s.giveaway
        ? "Free giveaway: no payment, no commission."
        : `You receive ${formatCad(s.subtotal_cents - s.commission_cents, "en-CA")} after pick-up`}</p>
      {canAct && s.sale_status === "confirmed" ? (
        <div className="flex flex-wrap gap-3">
          <form action={salePickupAction}>
            <input type="hidden" name="store" value={store} />
            <input type="hidden" name="fulfilmentId" value={s.fulfilment_id} />
            <button type="submit" className={buttonClass}>{s.delivery ? "Delivered to the customer" : "Customer picked it up"}</button>
          </form>
          {s.giveaway ? (
            <form action={releaseGiveawayAction}>
              <input type="hidden" name="store" value={store} />
              <input type="hidden" name="fulfilmentId" value={s.fulfilment_id} />
              <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
                Didn&apos;t show up: release it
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
  const [bookings, sales, requests, unread] = await Promise.all([listVendorBookings(store.id), listVendorSales(store.id), listBookingRequests(store.id), unreadByOrder(store.id)]);
  const passports = await customerPassports(store.id, [...bookings, ...sales, ...requests].map((x) => x.order_number));
  const photos = await listInspectionPhotos(bookings.filter((b) => ["confirmed", "active", "returned", "disputed"].includes(b.booking_status)).map((b) => b.booking_id));
  const openSales = sales.filter((x) => x.sale_status === "confirmed");
  const pastSales = sales.filter((x) => x.sale_status !== "confirmed");
  const canAct = canHandleBookings(store.role);
  const upcoming = bookings.filter((b) => ["confirmed", "active", "returned", "disputed"].includes(b.booking_status));
  const past = bookings.filter((b) => !upcoming.includes(b));
  const noticeText = notice && notice in NOTICES ? NOTICES[notice as keyof typeof NOTICES] : null;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Orders</h1>
      </header>
      {noticeText ? (
        <p role={ERROR_NOTICES.has(notice!) ? "alert" : "status"}
          className={`rounded-lg px-4 py-3 ${ERROR_NOTICES.has(notice!) ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{noticeText}</p>
      ) : null}
      {requests.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900">Booking requests</h2>
          <p className="text-sm text-zinc-600">Answer within 24 hours or the request lapses. Once you accept, the renter has 24 hours to pay; the dates stay held meanwhile.</p>
          <ul className="flex flex-col gap-3">{requests.map((r) => <RequestCard key={r.booking_id} r={r} store={store.id} canAct={canAct} unread={unread.get(r.order_number)} passport={passports.get(r.order_number)} />)}</ul>
        </section>
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-zinc-900">Sales and giveaways to hand over</h2>
        <p className="text-sm text-zinc-600">
          When the customer collects their item, press &quot;Customer picked it up&quot;. We take it off your stock and, for sales, send your share (after the 10% commission) to your payout account. If someone who claimed a giveaway doesn&apos;t come, release it so someone else can claim it.
        </p>
        {openSales.length === 0 ? <p className="text-zinc-600">Nothing waiting for pick-up.</p> : (
          <ul className="flex flex-col gap-3">{openSales.map((x) => <SaleCard key={x.fulfilment_id} s={x} store={store.id} canAct={canAct} unread={unread.get(x.order_number)} passport={passports.get(x.order_number)} />)}</ul>
        )}
      </section>
      <h2 className="text-lg font-semibold text-zinc-900">Rentals</h2>
      <p className="text-sm text-zinc-600">
        At pick-up, we place the refundable deposit on the customer&apos;s card before you hand the item over. When it comes back in good condition, the deposit is released and your share (after the 10% commission) is sent to your payout account.
      </p>
      {upcoming.length === 0 ? <p className="text-zinc-600">No current bookings.</p> : (
        <ul className="flex flex-col gap-3">{upcoming.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={canAct} photos={photos.get(b.booking_id)} unread={unread.get(b.order_number)} passport={passports.get(b.order_number)} />)}</ul>
      )}
      {past.length || pastSales.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900">Past</h2>
          <ul className="flex flex-col gap-3">
            {past.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={false} unread={unread.get(b.order_number)} passport={passports.get(b.order_number)} />)}
            {pastSales.map((x) => <SaleCard key={x.fulfilment_id} s={x} store={store.id} canAct={false} unread={unread.get(x.order_number)} passport={passports.get(x.order_number)} />)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function BookingsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading orders…</p>}>
        <Bookings searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
