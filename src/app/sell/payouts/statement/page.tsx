import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { formatCad } from "@/modules/sharing/format";
import { canReadPayoutStatement, storePayoutStatement } from "@/modules/vendors/payout-statement";
import { monctonToday, monthRange, statementTotals } from "@/modules/vendors/payout-statement-format";
import { getActiveStore } from "@/modules/vendors/service";

export const generateMetadata = localTitle("Payout statement", "Relevé des versements", { robots: { index: false } });

type SP = Promise<{ store?: string; month?: string }>;

async function Statement({ searchParams }: { searchParams: SP }) {
  const { store: storeId, month } = await searchParams;
  const user = await requireUser("/sell/payouts/statement");
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const locale = user.locale;
  const fr = locale === "fr-CA";
  const t = translator(fr);
  const money = (c: number) => formatCad(c, locale);
  const range = monthRange(month, monctonToday());
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${range.from}T12:00:00Z`));
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "America/Moncton" });
  const link = (m: string) => `/sell/payouts/statement?store=${store.id}&month=${m}`;

  const header = (
    <header>
      <p className="text-sm text-zinc-500">
        <Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link>
        {" · "}<Link href={`/sell/payouts?store=${store.id}`} className="underline">{t("Payouts", "Versements")}</Link>
      </p>
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Payout statement", "Relevé des versements")}</h1>
    </header>
  );

  if (!canReadPayoutStatement(store.role)) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <p className="text-zinc-700">{t("Only the store's owner and finance members can see payout statements.", "Seuls le propriétaire et les membres des finances de la boutique peuvent voir les relevés de versements.")}</p>
      </div>
    );
  }

  const rows = await storePayoutStatement(store.id, range.from, range.to);
  const totals = statementTotals(rows);

  return (
    <div className="flex flex-col gap-6">
      {header}
      <nav className="flex items-center gap-4 text-sm" aria-label={t("Month", "Mois")}>
        <Link href={link(range.prev)} className="underline">← {t("Previous month", "Mois précédent")}</Link>
        <span className="font-medium capitalize text-zinc-900">{monthName}</span>
        <Link href={link(range.next)} className="underline">{t("Next month", "Mois suivant")} →</Link>
      </nav>

      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-zinc-200 p-5 sm:grid-cols-4">
        <div><dt className="text-sm text-zinc-500">{t("Sales", "Ventes")}</dt><dd className="text-lg font-semibold">{money(totals.gross)}</dd></div>
        <div><dt className="text-sm text-zinc-500">{t("Commission", "Commission")}</dt><dd className="text-lg font-semibold">{money(totals.commission)}</dd></div>
        <div><dt className="text-sm text-zinc-500">{t("Taken back", "Repris")}</dt><dd className="text-lg font-semibold">{money(totals.takenBack)}</dd></div>
        <div><dt className="text-sm text-zinc-500">{t("Net to you", "Net pour vous")}</dt><dd className="text-lg font-semibold">{money(totals.net)}</dd></div>
      </dl>

      {rows.length === 0 ? (
        <p className="text-zinc-600">{t("No payouts or take-backs this month.", "Aucun versement ni montant repris ce mois-ci.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="py-2 pr-4 font-medium">{t("Date", "Date")}</th>
                <th className="py-2 pr-4 font-medium">{t("Order", "Commande")}</th>
                <th className="py-2 pr-4 font-medium">{t("What", "Type")}</th>
                <th className="py-2 pr-4 text-right font-medium">{t("Sales", "Ventes")}</th>
                <th className="py-2 pr-4 text-right font-medium">{t("Commission", "Commission")}</th>
                <th className="py-2 text-right font-medium">{t("Amount", "Montant")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.kind}-${r.stripe_reference}-${r.happened_at}`} className="border-b border-zinc-100">
                  <td className="py-2 pr-4">{dateFmt.format(new Date(r.happened_at))}</td>
                  <td className="py-2 pr-4">{r.order_number}</td>
                  <td className="py-2 pr-4">
                    {r.kind === "payout" ? t("Payout", "Versement") : t("Taken back after a refund", "Repris après un remboursement")}
                    {r.is_sandbox ? <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-900">{t("test", "test")}</span> : null}
                  </td>
                  <td className="py-2 pr-4 text-right">{r.gross_cents === null ? "" : money(r.gross_cents)}</td>
                  <td className="py-2 pr-4 text-right">{r.commission_cents === null ? "" : money(r.commission_cents)}</td>
                  <td className={`py-2 text-right font-medium ${r.amount_cents < 0 ? "text-red-800" : "text-zinc-900"}`}>{money(r.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-sm">
        <a href={`/sell/payouts/statement/csv?store=${store.id}&month=${range.month}`} className="underline">
          {t("Download this month as a spreadsheet (CSV)", "Télécharger ce mois en tableur (CSV)")}
        </a>
      </p>
      <p className="text-xs text-zinc-500">
        {t("Dates are in Atlantic time. Sales are your share of each order before commission and HST. Stripe sends money to your bank on its own schedule, usually within a few business days.",
          "Les dates sont à l'heure de l'Atlantique. Les ventes correspondent à votre part de chaque commande avant la commission et la TVH. Stripe verse l'argent dans votre compte bancaire selon son propre calendrier, habituellement en quelques jours ouvrables.")}
      </p>
    </div>
  );
}

export default function StatementPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading statement…" fr="Chargement du relevé…" />}>
        <Statement searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
