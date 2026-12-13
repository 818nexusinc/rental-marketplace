import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { localTitle } from "@/lib/page-title";
import { getInvoice } from "@/modules/booking/invoice";
import { formatCad } from "@/modules/sharing/format";
import { PrintButton } from "./print-button";

export const generateMetadata = localTitle("Invoice", "Facture");

type Params = Promise<{ number: string }>;

async function InvoicePage({ params }: { params: Params }) {
  const { number } = await params;
  const user = await requireUser(`/invoice/${number}`);
  if (!/^RM-[A-Z0-9]{6,16}$/.test(number)) notFound();
  const inv = await getInvoice(user.id, number);
  if (!inv) notFound();
  const fr = user.locale === "fr-CA";
  const t = (en: string, f: string) => (fr ? f : en);
  const money = (c: number) => formatCad(c, user.locale);
  const date = new Date(inv.issuedAt).toLocaleDateString(fr ? "fr-CA" : "en-CA", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Moncton" });

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 rounded-2xl border border-line bg-white p-8 print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">{t("Rental Marketplace", "Marché de location")}</p>
          <h1 className="text-3xl font-semibold">{t("Invoice", "Facture")}</h1>
          {inv.isSandbox ? <p className="text-sm font-semibold text-warn">{t("Test order: not a real charge", "Commande test : aucun vrai paiement")}</p> : null}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 text-sm">
          <dt className="text-zinc-500">{t("Number", "Numéro")}</dt><dd className="font-mono">{inv.orderNumber}</dd>
          <dt className="text-zinc-500">{t("Date", "Date")}</dt><dd>{date}</dd>
          <dt className="text-zinc-500">{t("Billed to", "Facturé à")}</dt><dd>{inv.customerName}</dd>
        </dl>
      </header>

      {inv.stores.map((s) => (
        <section key={s.name} className="flex flex-col gap-2">
          <h2 className="font-semibold">{s.name}</h2>
          {s.items.map((it, i) => (
            <div key={i} className="rounded-lg border border-line p-3 text-sm">
              <p className="font-medium">{it.title} <span className="font-normal text-zinc-500">{it.detail === "purchase" ? t("purchase", "achat") : it.detail}</span></p>
              <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4">
                {it.lines.map((l, j) => (<div key={j} className="contents"><dt className="text-zinc-600">{fr && l.fr ? l.fr : l.label}</dt><dd className="text-right tabular-nums">{l.cents ? money(l.cents) : ""}</dd></div>))}
                <dt className="border-t border-line pt-1 font-medium">{t("Item subtotal", "Sous-total de l'article")}</dt><dd className="border-t border-line pt-1 text-right font-medium tabular-nums">{money(it.subtotalCents)}</dd>
              </dl>
            </div>
          ))}
          {s.deliveryFeeCents ? <p className="flex justify-between text-sm"><span className="text-zinc-600">{t("Delivery", "Livraison")}</span><span className="tabular-nums">{money(s.deliveryFeeCents)}</span></p> : null}
        </section>
      ))}

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-line-strong pt-3 text-sm">
        <dt>{t("Subtotal", "Sous-total")}</dt><dd className="text-right tabular-nums">{money(inv.subtotalCents)}</dd>
        {inv.feesCents ? <><dt>{t("Service fee", "Frais de service")}</dt><dd className="text-right tabular-nums">{money(inv.feesCents)}</dd></> : null}
        <dt>{inv.taxLabel ?? t("Tax", "Taxe")}</dt><dd className="text-right tabular-nums">{money(inv.taxCents)}</dd>
        <dt className="text-base font-semibold">{t("Total charged", "Total facturé")}</dt><dd className="text-right text-base font-semibold tabular-nums">{money(inv.totalCents)}</dd>
        {inv.refundedCents ? <><dt className="text-kelp">{t("Refunded", "Remboursé")}</dt><dd className="text-right tabular-nums text-kelp">−{money(inv.refundedCents)}</dd></> : null}
      </dl>
      {inv.depositHoldCents ? <p className="text-sm text-zinc-600">{t(`Refundable deposit of ${money(inv.depositHoldCents)}: held on the card at pick-up, not charged unless there's damage or a late return.`, `Dépôt remboursable de ${money(inv.depositHoldCents)} : retenu sur la carte à la prise en charge, non débité sauf dommage ou retard.`)}</p> : null}
      <p className="text-xs text-zinc-500">{t("Prices in Canadian dollars. Prices shown are those agreed at checkout.", "Prix en dollars canadiens. Les prix affichés sont ceux convenus au paiement.")}</p>
      <PrintButton label={t("Print or save as PDF", "Imprimer ou enregistrer en PDF")} />
    </article>
  );
}

export default function Page({ params }: { params: Params }) {
  return (
    <main className="w-full px-4 py-10 print:py-0">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><InvoicePage params={params} /></Suspense>
    </main>
  );
}
