import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { listMyOrders } from "@/modules/booking/orders";
import { unreadByOrder } from "@/modules/messages/messages";
import { formatCad } from "@/modules/sharing/format";
import { ORDER_STATUS } from "./status";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your orders", "Vos commandes");

async function Orders() {
  const user = await requireUser("/orders");
  const fr = user.locale === "fr-CA";
  const [orders, unread] = await Promise.all([listMyOrders(user.id), unreadByOrder()]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{fr ? "Vos commandes" : "Your orders"}</h1>
        <p className="flex gap-4 text-sm"><Link href="/quotes" className="underline">{fr ? "Vos soumissions" : "Your quotes"}</Link><Link href="/cart" className="underline">{fr ? "Panier" : "Cart"}</Link></p>
      </div>
      {orders.length === 0 ? (
        <p className="text-zinc-600">{fr ? "Aucune commande pour l'instant." : "No orders yet."} <Link href="/browse" className="text-emerald-800 underline">{fr ? "Parcourir" : "Browse items"}</Link></p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {orders.map((o) => {
            const s = ORDER_STATUS[o.status];
            return (
              <li key={o.order_number}>
                <Link href={`/orders/${o.order_number}`} className="flex items-center justify-between gap-4 p-4 hover:bg-zinc-50">
                  <span className="flex flex-col"><span className="font-medium text-zinc-900">{o.title}</span><span className="text-sm text-zinc-500">{o.order_number}</span></span>
                  <span className="flex items-center gap-3">
                    {unread.get(o.order_number) ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">{fr ? `${unread.get(o.order_number)} nouveau(x) message(s)` : `${unread.get(o.order_number)} new message${unread.get(o.order_number) === 1 ? "" : "s"}`}</span> : null}
                    <span className={`rounded-full px-2 py-0.5 text-xs ${s?.tone ?? ""}`}>{s ? (fr ? s.fr : s.en) : o.status}</span>
                    <span className="tabular-nums">{formatCad(o.total_charged_cents, user.locale)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Orders /></Suspense>
    </main>
  );
}
