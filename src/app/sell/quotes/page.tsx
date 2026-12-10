import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { storeQuotes } from "@/modules/booking/quotes";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { answerQuoteAction } from "./actions";

export const generateMetadata = localTitle("Quotes", "Soumissions");

type SP = Promise<{ store?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  quoted: ["Quote sent. The customer has 7 days to accept and pay.", "Soumission envoyée. Le client a 7 jours pour accepter et payer."],
  declined: ["Request declined.", "Demande refusée."],
  invalid_amount: ["Enter the total in dollars (at least $1), and a deposit or 0.", "Entrez le total en dollars (au moins 1 $) et un dépôt ou 0."],
  already_answered: ["That request was already answered.", "Cette demande a déjà reçu une réponse."],
  not_allowed: ["Only the owner or a manager can answer quotes.", "Seuls le propriétaire ou un gestionnaire peuvent répondre."],
  contact_blocked: ["Not saved: remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.", "Non enregistré : retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

async function StoreQuotes({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/quotes");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const can = canManageListings(store.role);
  const quotes = await storeQuotes(store.id);
  const money = (c: number) => formatCad(c, user.locale);
  const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Quote requests", "Demandes de soumission")}</h1>
        <p className="text-zinc-700">{t("Customers ask for a price for several units or special dates. Your quote is a total for the whole booking (before HST); the customer pays online, and your usual 10% commission applies.",
          "Les clients demandent un prix pour plusieurs unités ou des dates spéciales. Votre soumission est un total pour toute la réservation (avant TVH); le client paie en ligne et la commission habituelle de 10 % s'applique.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      {quotes.length === 0 ? <p className="text-zinc-600">{t("No quote requests yet.", "Aucune demande pour l'instant.")}</p> : (
        <ul className="flex flex-col gap-3">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
              <p><span className="font-medium">{q.products?.title}</span> · ×{q.quantity} · {day(q.start_on)} – {day(q.end_on)}{q.business_name ? ` · ${q.business_name}` : ""} · <span className="text-zinc-600">{q.status}</span></p>
              <p className="whitespace-pre-line">“{q.message}”</p>
              {q.status === "quoted" ? <p>{t("Your quote:", "Votre soumission :")} {money(q.quoted_subtotal_cents!)}{q.quoted_deposit_cents ? ` · ${t("deposit", "dépôt")} ${money(q.quoted_deposit_cents)}` : ""}</p> : null}
              {q.status === "requested" && can ? (
                <form action={answerQuoteAction} className="flex flex-col gap-2">
                  <input type="hidden" name="organizationId" value={store.id} />
                  <input type="hidden" name="quoteId" value={q.id} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 font-medium">{t("Total for the booking, $", "Total de la réservation, $")}<input name="total" inputMode="decimal" className={inputClass} /></label>
                    <label className="flex flex-col gap-1 font-medium">{t("Refundable deposit, $", "Dépôt remboursable, $")}<input name="deposit" inputMode="decimal" defaultValue="0" className={inputClass} /></label>
                  </div>
                  <input name="note" maxLength={1000} placeholder={t("Note to the customer (optional)", "Note au client (facultatif)")} className={inputClass} />
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-lg bg-ink px-3 py-2 font-semibold text-white">{t("Send quote", "Envoyer")}</button>
                    <button type="submit" name="decline" value="1" className="rounded-lg border border-line-strong px-3 py-2 font-semibold">{t("Decline", "Refuser")}</button>
                  </div>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SellQuotesPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><StoreQuotes searchParams={searchParams} /></Suspense>
    </main>
  );
}
