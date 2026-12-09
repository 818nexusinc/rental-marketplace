import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { canHandleBookings, listVendorBookings, type VendorBooking } from "@/modules/booking/handover";
import { formatCad } from "@/modules/sharing/format";
import { getActiveStore } from "@/modules/vendors/service";
import { checkInAction, handOverAction } from "./actions";
import { ERROR_NOTICES, NOTICES } from "./notices";

export const metadata = { title: "Bookings" };

type SP = Promise<{ store?: string; notice?: string }>;

const STATUS: Record<string, string> = {
  confirmed: "Waiting for pick-up", active: "Out on rent", returned: "Returned", completed: "Completed",
  disputed: "Problem reported", cancelled: "Cancelled",
};

function day(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}

function DepositLine({ b }: { b: VendorBooking }) {
  if (!b.deposit) return null;
  const label: Record<string, string> = { pending: "held at pick-up", authorized: "on hold", released: "released", failed: "hold declined", captured: "captured" };
  return <span>Deposit {formatCad(b.deposit.amount_cents, "en-CA")} {label[b.deposit.status] ?? b.deposit.status}</span>;
}

function BookingCard({ b, store, canAct }: { b: VendorBooking; store: string; canAct: boolean }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-zinc-900">{b.title}</span>
        <span className="text-sm text-zinc-600">{STATUS[b.booking_status] ?? b.booking_status}</span>
      </div>
      <p className="text-sm text-zinc-700">{day(b.starts_at)} to {day(b.ends_at)} · Order {b.order_number}</p>
      <p className="flex flex-wrap gap-x-4 text-sm text-zinc-600">
        <span>You receive {formatCad(b.subtotal_cents - b.commission_cents, "en-CA")} after return</span>
        <DepositLine b={b} />
      </p>
      {canAct && b.booking_status === "confirmed" ? (
        <form action={handOverAction}>
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="bookingId" value={b.booking_id} />
          <button type="submit" className={buttonClass}>{b.deposit ? "Hold deposit and hand over" : "Mark as picked up"}</button>
        </form>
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

async function Bookings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/orders");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const bookings = await listVendorBookings(store.id);
  const canAct = canHandleBookings(store.role);
  const upcoming = bookings.filter((b) => ["confirmed", "active", "returned", "disputed"].includes(b.booking_status));
  const past = bookings.filter((b) => !upcoming.includes(b));
  const noticeText = notice && notice in NOTICES ? NOTICES[notice as keyof typeof NOTICES] : null;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Bookings</h1>
      </header>
      {noticeText ? (
        <p role={ERROR_NOTICES.has(notice!) ? "alert" : "status"}
          className={`rounded-lg px-4 py-3 ${ERROR_NOTICES.has(notice!) ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{noticeText}</p>
      ) : null}
      <p className="text-sm text-zinc-600">
        At pick-up, we place the refundable deposit on the customer&apos;s card before you hand the item over. When it comes back in good condition, the deposit is released and your share (after the 10% commission) is sent to your payout account.
      </p>
      {upcoming.length === 0 ? <p className="text-zinc-600">No current bookings.</p> : (
        <ul className="flex flex-col gap-3">{upcoming.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={canAct} />)}</ul>
      )}
      {past.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900">Past</h2>
          <ul className="flex flex-col gap-3">{past.map((b) => <BookingCard key={b.booking_id} b={b} store={store.id} canAct={false} />)}</ul>
        </section>
      ) : null}
    </div>
  );
}

export default function BookingsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading bookings…</p>}>
        <Bookings searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
