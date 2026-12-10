import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { formatCad } from "@/modules/sharing/format";
import { storeInsights, utilisation } from "@/modules/vendors/insights";
import { getActiveStore } from "@/modules/vendors/service";

export const generateMetadata = localTitle("Insights", "Statistiques");

type SP = Promise<{ store?: string }>;

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line p-4">
      <p className="text-sm text-zinc-600">{label}</p>
      <p className="text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {sub ? <p className="text-xs text-zinc-500">{sub}</p> : null}
    </div>
  );
}

async function InsightsView({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/insights");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const data = await storeInsights(store.id, 12);
  const money = (c: number) => formatCad(c, user.locale);
  const header = (
    <header className="flex flex-col gap-2">
      <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Insights", "Statistiques")}</h1>
    </header>
  );
  if (!data) return <div className="flex flex-col gap-6">{header}<p className="text-zinc-600">{t("Only the owner, managers and finance can see the store's numbers.", "Seuls le propriétaire, les gestionnaires et les finances voient les chiffres de la boutique.")}</p></div>;

  const tt = data.totals;
  const net = tt.gross_cents - tt.commission_cents - tt.refunded_cents;
  const max = Math.max(1, ...data.months.map((m) => m.rental_cents + m.sale_cents));
  const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-8">
      {header}
      <p className="text-sm text-zinc-600">{t("Last 12 months, orders paid online (before tax). Offline bookings are shown separately, from what you recorded.", "12 derniers mois, commandes payées en ligne (avant taxes). Les réservations hors ligne sont à part, selon ce que vous avez noté.")}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label={t("Sales and rentals", "Ventes et locations")} value={money(tt.gross_cents)} sub={t(`${tt.orders} orders`, `${tt.orders} commandes`)} />
        <Tile label={t("Yours after commission and refunds", "À vous après commission et remboursements")} value={money(net)} sub={t(`Commission ${money(tt.commission_cents)} · refunds ${money(tt.refunded_cents)}`, `Commission ${money(tt.commission_cents)} · remb. ${money(tt.refunded_cents)}`)} />
        <Tile label={t("Customers", "Clients")} value={String(tt.customers)} sub={t(`${tt.repeat_customers} came back`, `${tt.repeat_customers} sont revenus`)} />
        <Tile label={t("Offline bookings", "Réservations hors ligne")} value={String(tt.offline_bookings)} sub={t(`${money(tt.offline_cents)} recorded · ${tt.giveaways} giveaways handed over`, `${money(tt.offline_cents)} notés · ${tt.giveaways} dons remis`)} />
      </div>

      <section aria-labelledby="by-month" className="flex flex-col gap-3">
        <h2 id="by-month" className="text-lg font-semibold">{t("Rentals and sales by month", "Locations et ventes par mois")}</h2>
        <ul className="flex gap-4 text-sm text-zinc-700" aria-hidden="true">
          <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-rent" />{t("Rentals", "Locations")}</li>
          <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-buy" />{t("Sales", "Ventes")}</li>
        </ul>
        <div className="flex h-48 items-end gap-1.5 border-b border-line-strong" role="img"
          aria-label={t("Bar chart of rentals and sales per month; the same numbers are in the table below.", "Graphique des locations et ventes par mois; les mêmes chiffres sont dans le tableau ci-dessous.")}>
          {data.months.map((m) => (
            <div key={m.month} className="group relative flex h-full flex-1 flex-col justify-end gap-0.5" title={`${monthLabel(m.month)}: ${t("rentals", "locations")} ${money(m.rental_cents)}, ${t("sales", "ventes")} ${money(m.sale_cents)}`}>
              {m.sale_cents > 0 ? <div className="rounded-t bg-buy" style={{ height: `${(m.sale_cents / max) * 100}%` }} /> : null}
              {m.rental_cents > 0 ? <div className={`bg-rent ${m.sale_cents > 0 ? "" : "rounded-t"}`} style={{ height: `${(m.rental_cents / max) * 100}%` }} /> : null}
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 text-center text-xs text-zinc-500">{data.months.map((m) => <span key={m.month} className="flex-1">{monthLabel(m.month)}</span>)}</div>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t("Show as a table", "Afficher en tableau")}</summary>
          <table className="mt-2 w-full text-left tabular-nums">
            <thead><tr className="text-zinc-600"><th className="py-1">{t("Month", "Mois")}</th><th>{t("Rentals", "Locations")}</th><th>{t("Sales", "Ventes")}</th><th>{t("Orders", "Commandes")}</th><th>{t("Refunded", "Remboursé")}</th></tr></thead>
            <tbody>{data.months.map((m) => <tr key={m.month} className="border-t border-line"><td className="py-1">{m.month}</td><td>{money(m.rental_cents)}</td><td>{money(m.sale_cents)}</td><td>{m.orders}</td><td>{money(m.refunded_cents)}</td></tr>)}</tbody>
          </table>
        </details>
      </section>

      <section aria-labelledby="items" className="flex flex-col gap-3">
        <h2 id="items" className="text-lg font-semibold">{t("By item", "Par article")}</h2>
        {data.items.length === 0 ? <p className="text-zinc-600">{t("No live items yet.", "Aucun article en ligne.")}</p> : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="bg-fog text-zinc-600">
                <tr><th className="p-2">{t("Item", "Article")}</th><th className="p-2">{t("Earned", "Revenus")}</th><th className="p-2">{t("Orders", "Commandes")}</th>
                  <th className="p-2" title={t("Booked unit-days (online and offline) out of all unit-days in the period", "Jours-unités réservés (en ligne et hors ligne) sur l'ensemble de la période")}>{t("Booked", "Réservé")}</th>
                  <th className="p-2">{t("Page visits", "Visites")}</th></tr>
              </thead>
              <tbody>
                {data.items.map((i) => {
                  const u = utilisation(i, tt.days_in_period);
                  return (
                    <tr key={i.id} className="border-t border-line">
                      <td className="p-2"><Link href={`/l/${i.share_code}`} className="underline">{i.title}</Link></td>
                      <td className="p-2">{money(i.revenue_cents)}</td>
                      <td className="p-2">{i.orders}</td>
                      <td className="p-2"><span className="inline-flex items-center gap-2"><span className="inline-block h-2 w-16 overflow-hidden rounded bg-fog"><span className="block h-full bg-rent" style={{ width: `${u}%` }} /></span>{u}%</span></td>
                      <td className="p-2">{i.visits}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-zinc-500">{t("“Booked” counts rental days only; items you only sell stay at 0%.", "« Réservé » ne compte que les jours de location; les articles seulement à vendre restent à 0 %.")}</p>
      </section>
    </div>
  );
}

export default function InsightsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><InsightsView searchParams={searchParams} /></Suspense>
    </main>
  );
}
