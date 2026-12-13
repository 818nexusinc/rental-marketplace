import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { myQuotes } from "@/modules/booking/quotes";
import { formatCad } from "@/modules/sharing/format";
import { payQuoteAction, withdrawQuoteAction } from "./actions";

export const generateMetadata = localTitle("Your quotes", "Vos soumissions");

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  withdrawn: ["Quote request withdrawn.", "Demande de soumission retirée."],
  quote_unavailable: ["That quote has expired or is no longer open.", "Cette soumission a expiré ou n'est plus ouverte."],
  insufficient_inventory: ["Those dates are no longer free for that many units. Ask the store for a new quote.", "Ces dates ne sont plus libres pour autant d'unités. Demandez une nouvelle soumission."],
  vendor_not_payable: ["This store can't take online payments yet.", "Cette boutique n'accepte pas encore les paiements en ligne."],
  payments_off: ["Online checkout isn't open yet.", "Le paiement en ligne n'est pas encore ouvert."],
  under_review: ["Our team needs to check this order first. Nothing was charged.", "Notre équipe doit d'abord vérifier cette commande. Rien n'a été facturé."],
  email_unconfirmed: ["Confirm your email first.", "Confirmez d'abord votre courriel."],
  failed: ["Something went wrong. Nothing was charged; please try again.", "Un problème est survenu. Rien n'a été facturé; réessayez."],
};

async function Quotes({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/quotes");
  const { notice } = await searchParams;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const quotes = await myQuotes(user.id);
  const money = (c: number) => formatCad(c, user.locale);
  const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  const STATUS: Record<string, string> = { requested: t("Waiting for the store", "En attente de la boutique"), quoted: t("Quoted", "Soumission reçue"),
    declined: t("Declined by the store", "Refusée par la boutique"), withdrawn: t("Withdrawn", "Retirée"), expired: t("Expired", "Expirée"), ordered: t("Booked", "Réservée") };
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-500"><Link href="/orders" className="underline">{t("Your orders", "Vos commandes")}</Link></p>
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your quotes", "Vos soumissions")}</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      {quotes.length === 0 ? <p className="text-zinc-600">{t("No quotes yet. On a rental item, use “Ask for a quote” for several units or an event.", "Aucune soumission. Sur un article à louer, utilisez « Demander une soumission ».")}</p> : (
        <ul className="flex flex-col gap-3">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
              <p><Link href={`/l/${q.products?.share_code}`} className="font-medium underline">{q.products?.title}</Link> · {q.organizations?.display_name} · ×{q.quantity} · {day(q.start_on)} – {day(q.end_on)}</p>
              <p className="text-zinc-600">{STATUS[q.status]}{q.status === "quoted" && q.expires_at ? t(` · until ${day(q.expires_at)}`, ` · jusqu'au ${day(q.expires_at)}`) : ""}</p>
              {q.status === "quoted" ? <p className="text-base"><span className="font-semibold">{money(q.quoted_subtotal_cents!)}</span> {t("+ HST", "+ TVH")}{q.quoted_deposit_cents ? t(` · refundable deposit ${money(q.quoted_deposit_cents)} held at pick-up`, ` · dépôt remboursable de ${money(q.quoted_deposit_cents)} retenu à la cueillette`) : ""}</p> : null}
              {q.store_note ? <p className="rounded bg-fog p-2">{t("Store's note:", "Note de la boutique :")} {q.store_note}</p> : null}
              <div className="flex flex-wrap gap-2">
                {q.status === "quoted" ? (
                  <form action={payQuoteAction}><input type="hidden" name="quoteId" value={q.id} /><button type="submit" className={buttonClass}>{t("Accept and pay", "Accepter et payer")}</button></form>
                ) : null}
                {q.status === "requested" || q.status === "quoted" ? (
                  <form action={withdrawQuoteAction}><input type="hidden" name="quoteId" value={q.id} /><button type="submit" className="rounded-lg border border-line-strong px-3 py-2 font-medium">{t("Withdraw", "Retirer")}</button></form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function QuotesPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Quotes searchParams={searchParams} /></Suspense>
    </main>
  );
}
