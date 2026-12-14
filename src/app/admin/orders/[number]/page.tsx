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
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Order (staff)", robots: { index: false } };

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ notice?: string }> };


async function StaffOrder({ params, searchParams }: Props) {
  const { number } = await params;
  const { roles } = await requireStaff(`/admin/orders/${number}`);
  const { fr, t } = await staffT();
  const money = (c: number) => formatCad(c, fr ? "fr-CA" : "en-CA");
  const when = (iso: string) => new Date(iso).toLocaleString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" });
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
        <p className="text-sm text-zinc-500"><Link href="/admin" className="underline">{t("Open cases", "Dossiers ouverts")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{order.order_number}</h1>
        <p className="text-zinc-600">{order.status} · {t("paid", "payé")} {money(order.total_charged_cents)}{order.refunded_cents ? ` · ${t("refunded", "remboursé")} ${money(order.refunded_cents)}` : ""}{order.vendor_paid ? t(" · vendor paid", " · boutique payée") : ""}{order.is_sandbox ? " · TEST" : ""}</p>
      </header>
      {n ? <p role={n.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${n.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{fr ? n.fr : n.text}</p> : null}

      {order.bookings.map((b) => (
        <section key={b.id} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
          <h2 className="font-semibold text-zinc-900">{b.title}</h2>
          <p className="text-sm text-zinc-700">{when(b.starts_at)} {t("to", "au")} {when(b.ends_at)} · {t("booking", "réservation")} {b.status}</p>
          <InspectionGallery set={photos.get(b.id)} />
          {b.deposit ? <p className="text-sm text-zinc-700">{t("Deposit", "Dépôt")} {money(b.deposit.amount_cents)} : {b.deposit.status}{b.deposit.captured_cents ? `, ${t("captured", "prélevé")} ${money(b.deposit.captured_cents)}` : ""}</p> : null}
          {(b.status === "disputed" || b.status === "returned") && !order.vendor_paid ? (
            <form action={resolveDisputeAction} className="flex flex-col gap-2 rounded-lg bg-zinc-50 p-3">
              <input type="hidden" name="order" value={order.order_number} />
              <input type="hidden" name="bookingId" value={b.id} />
              <p className="text-sm font-medium text-zinc-900">{t("Settle this return", "Régler ce retour")}</p>
              {b.deposit?.status === "authorized" && hasAny(roles, CAN_CAPTURE) ? (
                <label className="flex flex-col gap-1 text-sm">{t("Capture from deposit (CAD, 0 to release it all; max", "Prélever sur le dépôt ($ CA, 0 pour tout libérer; max.")} {money(b.deposit.amount_cents)})
                  <input name="capture" defaultValue="0" inputMode="decimal" className={`${inputClass} w-40`} />
                </label>
              ) : <input type="hidden" name="capture" value="0" />}
              <label className="flex flex-col gap-1 text-sm">{t("Findings (required to capture; kept as inspection evidence)", "Constatations (obligatoires pour prélever; conservées comme preuve d'inspection)")}
                <textarea name="findings" rows={3} maxLength={2000} className={inputClass} />
              </label>
              <button type="submit" className={`${buttonClass} w-fit`}>{t("Settle and pay vendor", "Régler et payer la boutique")}</button>
            </form>
          ) : null}
        </section>
      ))}
      {order.sales.map((x) => (
        <section key={x.id} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-4">
          <h2 className="font-semibold text-zinc-900">{x.title}{x.quantity > 1 ? ` × ${x.quantity}` : ""}</h2>
          <p className="text-sm text-zinc-700">{t("Purchase for pick-up", "Achat à récupérer")} · {x.status === "confirmed" ? t("paid, not picked up yet", "payé, pas encore récupéré") : x.status}</p>
        </section>
      ))}

      {hasAny(roles, CAN_REFUND) && refundable > 0 && order.payment_intent ? (
        <form action={refundAction} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
          <input type="hidden" name="order" value={order.order_number} />
          <h2 className="font-semibold text-zinc-900">{t("Refund", "Remboursement")}</h2>
          <label className="flex flex-col gap-1 text-sm">{t("Amount (CAD, up to", "Montant ($ CA, jusqu'à")} {money(refundable)}). {order.vendor_paid
            ? t("The store is already paid: its share of the refund (the amount minus our commission and HST) is taken back from its Stripe payout.", "La boutique est déjà payée : sa part du remboursement (le montant moins notre commission et la TVH) est reprise sur son versement Stripe.")
            : t("A full refund cancels the order and frees the dates or stock.", "Un remboursement complet annule la commande et libère les dates ou le stock.")}
            <input name="amount" defaultValue={(refundable / 100).toFixed(2)} inputMode="decimal" className={`${inputClass} w-40`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">{t("Reason", "Raison")}
            <input name="reason" maxLength={500} required className={inputClass} />
          </label>
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Refund in Stripe", "Rembourser dans Stripe")}</button>
        </form>
      ) : null}

      <section>
        <h2 className="font-semibold text-zinc-900">{t("History", "Historique")}</h2>
        <ol className="mt-2 flex flex-col gap-1 text-sm text-zinc-700">
          {order.history.map((h, i) => <li key={i}>{when(h.created_at)}: {h.subject_type} → {h.to_status}{h.note ? ` (${h.note})` : ""}</li>)}
        </ol>
      </section>
      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
        <h2 className="font-semibold text-zinc-900">{t("Customer and store messages", "Messages du client et de la boutique")} ({messages.length})</h2>
        {messages.length === 0 ? <p className="text-sm text-zinc-600">{t("No messages.", "Aucun message.")}</p> : (
          <ol className="flex flex-col gap-1 text-sm">
            {messages.map((m) => (
              <li key={m.id}><span className="text-zinc-500">{when(m.created_at)} · {m.author_side}:</span> <span className="whitespace-pre-line">{m.body}</span></li>
            ))}
          </ol>
        )}
        <p className="text-xs text-zinc-500">{t("Read only. Staff read conversations to handle a case, not to monitor customers.", "Lecture seule. Le personnel lit les conversations pour traiter un dossier, pas pour surveiller les clients.")}</p>
      </section>
    </div>
  );
}

export default function StaffOrderPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><StaffOrder {...props} /></Suspense>
    </main>
  );
}
