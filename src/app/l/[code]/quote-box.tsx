import { inputClass } from "@/components/form";
import type { Locale } from "@/modules/sharing/format";
import type { PublicListing } from "@/modules/sharing/queries";
import { requestQuoteAction } from "./actions";

const ERRORS: Record<string, [string, string]> = {
  contact_blocked: ["Not saved: remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.", "Non enregistré : retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application."],
  invalid_quantity: ["The store doesn't have that many. Try fewer.", "La boutique n'en a pas autant. Essayez moins."],
  invalid_dates: ["Pick a return date after the start date, from today on.", "Choisissez un retour après le début, à partir d'aujourd'hui."],
  message_required: ["Tell the store what you need.", "Dites à la boutique ce dont vous avez besoin."],
  too_many_open: ["You have 5 quotes open. Wait for answers or withdraw one.", "Vous avez 5 soumissions ouvertes. Attendez les réponses ou retirez-en une."],
  already_open: ["You already asked this store for a quote on this item.", "Vous avez déjà demandé une soumission pour cet article."],
  own_listing: ["This is your own item.", "C'est votre propre article."],
};

/** For several units, an event or a business: ask the store for a price. */
export function QuoteBox({ listing, locale, lang, error }: { listing: PublicListing; locale: Locale; lang: string | null; error?: string }) {
  const fr = locale === "fr-CA";
  const t = (en: string, f: string) => (fr ? f : en);
  return (
    <details id="quote" open={Boolean(error)} className="rounded-2xl border border-line bg-white">
      <summary className="flex min-h-12 cursor-pointer items-center px-5 font-semibold text-ink">{t("Need several, or for an event? Ask for a quote", "Plusieurs unités ou un événement? Demandez une soumission")}</summary>
      <form action={requestQuoteAction} className="flex flex-col gap-3 border-t border-line p-5 text-sm">
        <input type="hidden" name="code" value={listing.share_code} />
        {lang ? <input type="hidden" name="lang" value={lang} /> : null}
        {error && ERRORS[error] ? <p role="alert" className="text-danger">{fr ? ERRORS[error][1] : ERRORS[error][0]}</p> : error ? <p role="alert" className="text-danger">{t("That didn't go through. Please try again.", "Cela n'a pas fonctionné. Réessayez.")}</p> : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 font-medium">{t("How many", "Combien")}<input name="quantity" type="number" min={1} max={500} defaultValue={2} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("From", "Du")}<input name="start" type="date" required className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Return", "Retour")}<input name="end" type="date" required className={inputClass} /></label>
        </div>
        <label className="flex flex-col gap-1 font-medium">{t("Business or event (optional)", "Entreprise ou événement (facultatif)")}<input name="business" maxLength={120} className={inputClass} /></label>
        <label className="flex flex-col gap-1 font-medium">{t("What do you need?", "De quoi avez-vous besoin?")}<textarea name="message" required maxLength={1000} rows={3} className={inputClass} /></label>
        <button type="submit" className="self-start rounded-lg bg-ink px-4 py-2 font-semibold text-white">{t("Ask for a quote", "Demander une soumission")}</button>
        <p className="text-zinc-600">{t("Nothing to pay now. The store answers with a total price; you then pay online like any booking.", "Rien à payer maintenant. La boutique répond avec un prix total; vous payez ensuite en ligne comme une réservation.")}</p>
      </form>
    </details>
  );
}
