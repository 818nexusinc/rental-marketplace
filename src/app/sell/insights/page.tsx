import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { formatCad } from "@/modules/sharing/format";
import { storeInsights, utilisation } from "@/modules/vendors/insights";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { agentAvailable } from "@/modules/ai/runner";
import { openPriceProposals } from "@/modules/ai/store-agents";
import { decideProposalAction, suggestPricesAction } from "./actions";
import { SummaryPanel } from "./summary-panel";

export const generateMetadata = localTitle("Insights", "Statistiques");

type SP = Promise<{ store?: string; notice?: string }>;

const NOTICES: Record<string, [string, string]> = {
  proposed: ["Price suggestions are ready below. Nothing changes until you apply one.", "Des suggestions de prix sont prêtes ci-dessous. Rien ne change avant que vous en appliquiez une."],
  no_change: ["No price changes suggested: your numbers don't call for one right now.", "Aucun changement suggéré : vos chiffres n'en demandent pas pour l'instant."],
  ai_off: ["The pricing assistant isn't switched on.", "L'assistant de prix n'est pas activé."],
  ai_failed: ["The assistant couldn't answer. Please try later.", "L'assistant n'a pas pu répondre. Réessayez plus tard."],
  ai_refused: ["The assistant couldn't answer. Please try later.", "L'assistant n'a pas pu répondre. Réessayez plus tard."],
  proposal_applied: ["Price updated.", "Prix mis à jour."],
  proposal_rejected: ["Suggestion dismissed.", "Suggestion écartée."],
  proposal_price_changed: ["The price changed since this was suggested, so it wasn't applied.", "Le prix a changé depuis la suggestion; elle n'a pas été appliquée."],
  proposal_expired: ["That suggestion had expired.", "Cette suggestion avait expiré."],
  not_allowed: ["Only the owner or a manager can do that.", "Seuls le propriétaire ou un gestionnaire peuvent faire cela."],
};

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
  const { store: storeId, notice } = await searchParams;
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
  const canAct = canManageListings(store.role);
  const [pricingOn, summaryOn, proposals] = await Promise.all([
    canAct ? agentAvailable("pricing", 2) : false, canAct ? agentAvailable("vendor_success") : false, canAct ? openPriceProposals(store.id) : [],
  ]);
  const net = tt.gross_cents - tt.commission_cents - tt.refunded_cents;
  const max = Math.max(1, ...data.months.map((m) => m.rental_cents + m.sale_cents));
  const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-8">
      {header}
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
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

      {pricingOn || summaryOn || proposals.length ? (
        <section aria-labelledby="assistant" className="flex flex-col gap-4 rounded-2xl border border-line p-5">
          <h2 id="assistant" className="text-lg font-semibold">{t("Assistant", "Assistant")}</h2>
          <p className="text-sm text-zinc-600">{t("AI reads the numbers above and makes suggestions. Nothing changes in your store until you apply it.", "L'IA lit les chiffres ci-dessus et fait des suggestions. Rien ne change dans votre boutique avant que vous l'appliquiez.")}</p>
          {summaryOn ? <SummaryPanel organizationId={store.id} fr={fr} /> : null}
          {pricingOn ? (
            <form action={suggestPricesAction}>
              <input type="hidden" name="organizationId" value={store.id} />
              <button type="submit" className="rounded-lg border border-line-strong px-4 py-2 font-semibold hover:border-ink">{t("Suggest prices", "Suggérer des prix")}</button>
            </form>
          ) : null}
          {proposals.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {proposals.map((p) => {
                const before = p.payload.daily_rate_cents != null ? p.payload.was.daily_rate_cents : p.payload.was.sale_price_cents;
                const after = p.payload.daily_rate_cents ?? p.payload.sale_price_cents;
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fog p-3">
                    <span><span className="font-medium">{p.title}</span>: {before != null ? money(before) : "?"} → <span className="font-semibold">{after != null ? money(after) : "?"}</span>{p.payload.daily_rate_cents != null ? t("/day", "/jour") : ""}<br /><span className="text-zinc-600">{p.rationale}</span></span>
                    <form action={decideProposalAction} className="flex gap-2">
                      <input type="hidden" name="organizationId" value={store.id} />
                      <input type="hidden" name="proposalId" value={p.id} />
                      <button type="submit" name="apply" value="1" className="rounded-lg bg-ink px-3 py-1.5 font-semibold text-white">{t("Apply", "Appliquer")}</button>
                      <button type="submit" name="apply" value="0" className="rounded-lg border border-line-strong px-3 py-1.5 font-semibold">{t("Dismiss", "Écarter")}</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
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
