import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { getOrderForStaff } from "@/modules/admin/cases";
import { CAN_CAPTURE, CAN_REFUND, hasAny, requireStaff } from "@/modules/admin/staff";
import { formatCad } from "@/modules/sharing/format";
import { refundAction, resolveDisputeAction } from "../../actions";
import { InspectionGallery } from "@/components/inspection-gallery";
import { listInspectionPhotos } from "@/modules/booking/inspections";
import { listMessagesForStaff } from "@/modules/messages/messages";
import { STAFF_NOTICES } from "../../notices";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../../setup-problem";

export const metadata = { title: "Order (staff)", robots: { index: false } };

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ notice?: string }> };
const money = (c: number) => formatCad(c, "en-CA");
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: "America/Moncton" });

async function StaffOrder({ params, searchParams }: Props) {
  const { number } = await params;
  const { roles } = await requireStaff(`/admin/orders/${number}`);
  const { notice } = await searchParams;
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const order = await getOrderForStaff(number);
  if (!order) notFound();
  const n = notice ? STAFF_NOTICES[notice] : undefined;
  const refundable = order.total_charged_cents - order.refunded_cents;
  const [photos, messages] = await Promise.all([listInspectionPhotos(order.bookings.map((b) => b.id)), listMessagesForStaff(order.id)]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href="/admin" className="underline">Open cases</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{order.order_number}</h1>
        <p className="text-zinc-600">{order.status} · paid {money(order.total_charged_cents)}{order.refunded_cents ? ` · refunded ${money(order.refunded_cents)}` : ""}{order.vendor_paid ? " · vendor paid" : ""}{order.is_sandbox ? " · TEST" : ""}</p>
      </header>
      {n ? <p role={n.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${n.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{n.text}</p> : null}

      {order.bookings.map((b) => (
        <section key={b.id} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
          <h2 className="font-semibold text-zinc-900">{b.title}</h2>
          <p className="text-sm text-zinc-700">{when(b.starts_at)} to {when(b.ends_at)} · booking {b.status}</p>
          <InspectionGallery set={photos.get(b.id)} />
          {b.deposit ? <p className="text-sm text-zinc-700">Deposit {money(b.deposit.amount_cents)}: {b.deposit.status}{b.deposit.captured_cents ? `, captured ${money(b.deposit.captured_cents)}` : ""}</p> : null}
          {(b.status === "disputed" || b.status === "returned") && !order.vendor_paid ? (
            <form action={resolveDisputeAction} className="flex flex-col gap-2 rounded-lg bg-zinc-50 p-3">
              <input type="hidden" name="order" value={order.order_number} />
              <input type="hidden" name="bookingId" value={b.id} />
              <p className="text-sm font-medium text-zinc-900">Settle this return</p>
              {b.deposit?.status === "authorized" && hasAny(roles, CAN_CAPTURE) ? (
                <label className="flex flex-col gap-1 text-sm">Capture from deposit (CAD, 0 to release it all; max {money(b.deposit.amount_cents)})
                  <input name="capture" defaultValue="0" inputMode="decimal" className={`${inputClass} w-40`} />
                </label>
              ) : <input type="hidden" name="capture" value="0" />}
              <label className="flex flex-col gap-1 text-sm">Findings (required to capture; kept as inspection evidence)
                <textarea name="findings" rows={3} maxLength={2000} className={inputClass} />
              </label>
              <button type="submit" className={`${buttonClass} w-fit`}>Settle and pay vendor</button>
            </form>
          ) : null}
        </section>
      ))}
      {order.sales.map((x) => (
        <section key={x.id} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-4">
          <h2 className="font-semibold text-zinc-900">{x.title}{x.quantity > 1 ? ` × ${x.quantity}` : ""}</h2>
          <p className="text-sm text-zinc-700">Purchase for pick-up · {x.status === "confirmed" ? "paid, not picked up yet" : x.status}</p>
        </section>
      ))}

      {hasAny(roles, CAN_REFUND) && refundable > 0 && order.payment_intent ? (
        <form action={refundAction} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
          <input type="hidden" name="order" value={order.order_number} />
          <h2 className="font-semibold text-zinc-900">Refund</h2>
          <label className="flex flex-col gap-1 text-sm">Amount (CAD, up to {money(refundable)}). {order.vendor_paid
            ? "The store is already paid: its share of the refund (the amount minus our commission and HST) is taken back from its Stripe payout."
            : "A full refund cancels the order and frees the dates or stock."}
            <input name="amount" defaultValue={(refundable / 100).toFixed(2)} inputMode="decimal" className={`${inputClass} w-40`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">Reason
            <input name="reason" maxLength={500} required className={inputClass} />
          </label>
          <button type="submit" className={`${buttonClass} w-fit`}>Refund in Stripe</button>
        </form>
      ) : null}

      <section>
        <h2 className="font-semibold text-zinc-900">History</h2>
        <ol className="mt-2 flex flex-col gap-1 text-sm text-zinc-700">
          {order.history.map((h, i) => <li key={i}>{when(h.created_at)}: {h.subject_type} → {h.to_status}{h.note ? ` (${h.note})` : ""}</li>)}
        </ol>
      </section>
      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
        <h2 className="font-semibold text-zinc-900">Customer and store messages ({messages.length})</h2>
        {messages.length === 0 ? <p className="text-sm text-zinc-600">No messages.</p> : (
          <ol className="flex flex-col gap-1 text-sm">
            {messages.map((m) => (
              <li key={m.id}><span className="text-zinc-500">{when(m.created_at)} · {m.author_side}:</span> <span className="whitespace-pre-line">{m.body}</span></li>
            ))}
          </ol>
        )}
        <p className="text-xs text-zinc-500">Read only. Staff read conversations to handle a case, not to monitor customers.</p>
      </section>
    </div>
  );
}

export default function StaffOrderPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><StaffOrder {...props} /></Suspense>
    </main>
  );
}
