import { io } from "next/cache";
import { buttonClass, inputClass } from "@/components/form";
import { addDays, checkRentalDates, todayInMoncton, type DateCheck } from "@/modules/booking/dates";
import { availableForRange, getAvailability, type DayAvailability } from "@/modules/booking/availability";
import { formatCad, type Locale } from "@/modules/sharing/format";
import type { PublicListing } from "@/modules/sharing/queries";
import { modeFromEnv } from "@/modules/integrations/registry";
import { addToCartAction, bookRental } from "./actions";
import { taxEnabled } from "@/modules/payments/tax";
import { getListingPricing } from "@/modules/pricing/extras";
import { getListingAddons, getListingAgreement } from "@/modules/booking/rental-extras";
import { DeliveryOption } from "./delivery-option";

const CALENDAR_DAYS = 56;

const BOOKING_ERRORS: Record<string, { en: string; fr: string }> = {
  cart_full: { en: "Your cart is full (10 items). Check out or remove something first.", fr: "Votre panier est plein (10 articles). Payez ou retirez un article d'abord." },
  email_unconfirmed: { en: "Confirm your email first, using the link we sent you.", fr: "Confirmez d'abord votre courriel avec le lien envoyé." },
  insufficient_inventory: { en: "Someone just booked those dates. Try other dates.", fr: "Ces dates viennent d'être réservées. Essayez d'autres dates." },
  vendor_not_payable: { en: "This store can't take online bookings yet.", fr: "Cette boutique n'accepte pas encore les réservations en ligne." },
  request_only: { en: "The vendor approves each booking. Send a request instead.", fr: "Le vendeur approuve chaque réservation. Envoyez plutôt une demande." },
  instant_only: { en: "This item can now be booked instantly. Try again.", fr: "Cet article se réserve maintenant directement. Réessayez." },
  own_listing: { en: "This is your own item.", fr: "C'est votre propre article." },
  listing_unavailable: { en: "This item isn't available right now.", fr: "Cet article n'est pas disponible pour le moment." },
  payments_off: { en: "Online booking isn't open yet.", fr: "La réservation en ligne n'est pas encore ouverte." },
  cancelled: { en: "Booking cancelled. Your dates were released.", fr: "Réservation annulée. Les dates ont été libérées." },
  verification_required: { en: "Verify your phone and add your home address to rent.", fr: "Vérifiez votre téléphone et ajoutez votre adresse domiciliaire pour louer." },
  id_required: { en: "This item needs a photo ID check.", fr: "Cet article demande une vérification de pièce d'identité." },
  under_review: { en: "Our team needs to check this order first, usually within a day. Nothing has been charged; please try again later.", fr: "Notre équipe doit d'abord vérifier cette commande, généralement en moins d'un jour. Rien n'a été facturé; réessayez plus tard." },
  no_delivery: { en: "This store doesn't deliver. Choose pick-up.", fr: "Cette boutique ne livre pas. Choisissez la prise en charge." },
  outside_delivery_area: { en: "That address is outside the store's delivery area. Choose pick-up or another address.", fr: "Cette adresse est hors de la zone de livraison. Choisissez la prise en charge ou une autre adresse." },
  invalid_address: { en: "Check the delivery address: street, town and postal code (like E1C 4B5).", fr: "Vérifiez l'adresse de livraison : rue, ville et code postal (ex. E1C 4B5)." },
  closed_day: { en: "The store is closed on your pick-up or return day. Choose other days.", fr: "La boutique est fermée le jour de prise en charge ou de retour. Choisissez d'autres jours." },
  promo_invalid: { en: "That promo code doesn't apply here (wrong store, expired, already used or below its minimum).", fr: "Ce code promo ne s'applique pas ici (autre boutique, expiré, déjà utilisé ou sous le minimum)." },
  invalid_addons: { en: "Those add-ons changed. Choose them again.", fr: "Ces options ont changé. Choisissez-les de nouveau." },
  agreement_required: { en: "Tick the box and type your name to sign the store's rental terms.", fr: "Cochez la case et tapez votre nom pour signer les conditions de la boutique." },
  agreement_changed: { en: "The store just updated its rental terms. Read them and sign again.", fr: "La boutique vient de modifier ses conditions. Relisez-les et signez de nouveau." },
  price_changed: { en: "The price just changed. Check it and try again.", fr: "Le prix vient de changer. Vérifiez-le et réessayez." },
  failed: { en: "Something went wrong starting checkout. Please try again.", fr: "Un problème est survenu. Veuillez réessayer." },
};

const ERRORS: Record<Exclude<DateCheck, { kind: "none" | "quote" }>["code"], { en: string; fr: string }> = {
  invalid_dates: { en: "Choose a pick-up day and a later return day.", fr: "Choisissez une date de prise en charge et une date de retour ultérieure." },
  in_past: { en: "The pick-up day has already passed.", fr: "La date de prise en charge est déjà passée." },
  too_far: { en: "Bookings open up to a year ahead.", fr: "Les réservations sont possibles jusqu'à un an à l'avance." },
  below_minimum: { en: "This item has a minimum rental period.", fr: "Cet article a une durée de location minimale." },
  above_maximum: { en: "That's longer than this item can be rented for.", fr: "C'est plus long que la durée maximale de location." },
  closed_day: { en: "The store is closed on your pick-up or return day. Choose other days.", fr: "La boutique est fermée le jour de prise en charge ou de retour. Choisissez d'autres jours." },
};

function Calendar({ days, locale, start, end }: { days: DayAvailability[]; locale: Locale; start?: string; end?: string }) {
  const fr = locale === "fr-CA";
  const first = days[0] ? new Date(`${days[0].day}T00:00:00Z`).getUTCDay() : 0;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const headers = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(Date.UTC(2026, 10, 1 + i)))); // Nov 1 2026 is a Sunday
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-zinc-600" aria-hidden="true">
        {headers.map((h, i) => <span key={i}>{h}</span>)}
      </div>
      <ul className="grid grid-cols-7 gap-1 text-center text-sm" aria-label={fr ? "Disponibilité" : "Availability"}>
        {Array.from({ length: first }, (_, i) => <li key={`pad${i}`} aria-hidden="true" />)}
        {days.map((d) => {
          const date = new Date(`${d.day}T00:00:00Z`);
          const free = d.available > 0;
          const label = `${month.format(date)}: ${free ? (fr ? "disponible" : "available") : (fr ? "complet" : "booked")}`;
          // The chosen dates light up: pick-up through the day before return.
          const chosen = start && end && d.day >= start && d.day < end;
          return (
            <li key={d.day} title={label} aria-label={label}
              className={`rounded-lg py-1.5 font-semibold transition-colors ${chosen && free ? "bg-rent text-white" : free ? "bg-rent-soft text-ink" : "bg-[repeating-linear-gradient(135deg,var(--color-zinc-100)_0_4px,var(--color-zinc-200)_4px_8px)] text-zinc-500 line-through"}`}>
              {date.getUTCDate()}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-zinc-600">
        {fr ? "En bleu : disponible. Barré : complet. En jaune : vos dates." : "Blue: available. Crossed out: booked. Yellow: your dates."}
      </p>
    </div>
  );
}

export async function RentalDates({ listing, locale, start, end, lang, bookingError }: {
  listing: PublicListing; locale: Locale; start?: string; end?: string; lang: string | null; bookingError?: string;
}) {
  const fr = locale === "fr-CA";
  await io(); // "today" is per request, never part of the cached shell
  const today = todayInMoncton();
  const [pricing, addons, agreement] = await Promise.all([getListingPricing(listing.share_code), getListingAddons(listing.share_code), getListingAgreement(listing.share_code)]);
  const check = checkRentalDates(listing, start, end, today, pricing);
  const calendar = await getAvailability(listing.share_code, today, CALENDAR_DAYS);

  let free: number | null = null;
  if (check.kind === "quote") {
    const span = Math.round((Date.parse(check.end) - Date.parse(check.start)) / 86_400_000);
    const days = check.end <= addDays(today, CALENDAR_DAYS) ? calendar : await getAvailability(listing.share_code, check.start, Math.min(span, 120));
    free = span <= 120 ? availableForRange(days, check.start, check.end) : null;
  }
  const money = (c: number) => formatCad(c, locale);
  const paymentsMode = modeFromEnv(process.env.STRIPE_CONNECT_MODE);
  const sandbox = paymentsMode === "sandbox";
  const taxOn = taxEnabled();
  const bookable = paymentsMode !== "disabled";
  const onRequest = listing.booking_mode === "request";

  return (
    <section aria-labelledby="dates" className="theme-rent flex flex-col gap-4 rounded-2xl border border-line border-t-4 border-t-accent bg-white p-5 shadow-card">
      <h2 id="dates" className="text-xl font-semibold text-ink">{fr ? "Vérifier les dates" : "Check dates"}</h2>
      {calendar.length ? <Calendar days={calendar} locale={locale} start={check.kind === "quote" ? check.start : undefined} end={check.kind === "quote" ? check.end : undefined} /> : null}

      <form method="get" className="grid grid-cols-2 gap-3" action="#dates">
        {lang ? <input type="hidden" name="lang" value={lang} /> : null}
        <div className="flex flex-col gap-1">
          <label htmlFor="start" className="text-sm font-semibold text-ink">{fr ? "Prise en charge" : "Pick up"}</label>
          <input id="start" name="start" type="date" min={today} max={addDays(today, 365)} defaultValue={start} required className={inputClass} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="end" className="text-sm font-semibold text-ink">{fr ? "Retour" : "Return"}</label>
          <input id="end" name="end" type="date" min={addDays(today, 1)} defaultValue={end} required className={inputClass} />
        </div>
        <button type="submit" className={`${buttonClass} col-span-2`}>{fr ? "Voir le prix" : "See price"}</button>
      </form>

      {pricing.durationDiscounts?.length ? (
        <p className="text-sm text-kelp">{pricing.durationDiscounts.map((t) => fr ? `${t.minDays} jours et plus : -${t.percent} %` : `${t.minDays}+ days: ${t.percent}% off`).join(" · ")}</p>
      ) : null}
      {pricing.monthlyRateCents ? <p className="text-sm text-zinc-600">{fr ? `Au mois : ${money(pricing.monthlyRateCents)} (30 jours)` : `Monthly: ${money(pricing.monthlyRateCents)} (30 days)`}</p> : null}
      {listing.min_rental_days && listing.min_rental_days > 1 ? (
        <p className="text-xs text-zinc-500">{fr ? `Minimum ${listing.min_rental_days} jours.` : `Minimum ${listing.min_rental_days} days.`}</p>
      ) : null}

      {check.kind === "error" ? (
        <p role="alert" className="text-sm text-red-700">{fr ? ERRORS[check.code].fr : ERRORS[check.code].en}</p>
      ) : null}

      {check.kind === "quote" ? (
        <div className="flex enter flex-col gap-2 rounded-2xl bg-fog p-4" aria-live="polite">
          <p className={`text-sm font-semibold ${free == null ? "text-ink" : free ? "text-kelp" : "text-red-700"}`}>
            {free == null
              ? (fr ? "Disponibilité confirmée à la réservation." : "Availability is confirmed when you book.")
              : free > 0
                ? (fr ? `Disponible (${free} libre${free > 1 ? "s" : ""}).` : `Available (${free} free).`)
                : (fr ? "Déjà réservé à ces dates. Essayez d'autres dates." : "Already booked for those dates. Try other dates.")}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            {check.quote.lines.map((line) => (
              <div key={line.label} className="contents">
                <dt className="text-zinc-600">{fr ? line.fr : line.label}</dt>
                <dd className="text-right tabular-nums">{line.cents ? money(line.cents) : ""}</dd>
              </div>
            ))}
            {check.quote.cleaningFeeCents ? (<>
              <dt className="text-zinc-600">{fr ? "Frais de nettoyage" : "Cleaning fee"}</dt>
              <dd className="text-right tabular-nums">{money(check.quote.cleaningFeeCents)}</dd>
            </>) : null}
            <dt className="border-t border-line-strong pt-1 font-semibold text-ink">{fr ? "Sous-total" : "Subtotal"}</dt>
            <dd className="border-t border-line-strong pt-1 text-right font-semibold tabular-nums">{money(check.quote.subtotalCents)}</dd>
            {check.quote.depositCents ? (<>
              <dt className="text-zinc-600">{fr ? "Dépôt remboursable : retenu sur votre carte à la prise en charge, pas payé maintenant (pas une assurance)" : "Refundable deposit: held on your card at pick-up, not charged now (not insurance)"}</dt>
              <dd className="text-right tabular-nums">{money(check.quote.depositCents)}</dd>
            </>) : null}
          </dl>
          <p className="text-xs text-zinc-500">{taxOn
            ? (fr ? "TVH ajoutée au paiement, selon le lieu de prise en charge." : "HST is added at checkout, based on the pick-up location.")
            : (fr ? "Aucune taxe n'est calculée pour l'instant." : "No sales tax is calculated yet.")}</p>
        </div>
      ) : null}

      {bookingError ? (
        <p role="alert" className="text-sm text-red-700">{(BOOKING_ERRORS[bookingError] ?? BOOKING_ERRORS.failed)[fr ? "fr" : "en"]}</p>
      ) : null}

      {bookable && check.kind === "quote" && free !== 0 ? (
        <form action={bookRental} className="flex flex-col gap-2">
          <input type="hidden" name="code" value={listing.share_code} />
          <input type="hidden" name="start" value={check.start} />
          <input type="hidden" name="end" value={check.end} />
          {lang ? <input type="hidden" name="lang" value={lang} /> : null}
          <DeliveryOption shareCode={listing.share_code} locale={locale} kind="rental" />
          {addons.length ? (
            <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
              <legend className="px-1 font-semibold text-ink">{fr ? "Options (facultatif)" : "Add-ons (optional)"}</legend>
              {addons.map((a) => (
                <label key={a.id} className="flex items-center justify-between gap-3">
                  <span>{a.name} <span className="text-zinc-500">{money(a.price_cents)}{a.per_day ? (fr ? " / jour" : " / day") : ""}</span></span>
                  <select name={`addon_${a.id}`} defaultValue="0" className={`${inputClass} w-20`} aria-label={a.name}>
                    {Array.from({ length: a.max_quantity + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </label>
              ))}
              <p className="text-xs text-zinc-500">{fr ? "Ajoutées au total au paiement." : "Added to the total at checkout."}</p>
            </fieldset>
          ) : null}
          <label className="flex items-center gap-2 text-sm"><span className="shrink-0 text-zinc-600">{fr ? "Code promo" : "Promo code"}</span>
            <input name="promo" maxLength={20} autoCapitalize="characters" className={`${inputClass} h-10 w-40 uppercase`} /></label>
          {agreement ? (
            <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
              <details>
                <summary className="cursor-pointer font-semibold text-ink">{fr ? `Conditions de location de ${agreement.store_name}` : `${agreement.store_name}'s rental terms`} (v{agreement.version})</summary>
                <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-fog p-3 text-zinc-700">{agreement.body}</div>
              </details>
              <input type="hidden" name="agreementSha" value={agreement.body_sha256} />
              <label className="flex items-start gap-2"><input type="checkbox" name="agree" required className="mt-1" />
                <span>{fr ? "J'ai lu et j'accepte ces conditions." : "I've read and agree to these terms."}</span></label>
              <label className="flex flex-col gap-1">{fr ? "Votre nom complet (signature)" : "Your full name (signature)"}
                <input name="signedName" required minLength={2} maxLength={120} autoComplete="name" className={inputClass} /></label>
              <p className="text-xs text-zinc-500">{fr ? "Rédigées par la boutique. Une copie est jointe à votre commande." : "Written by the store. A copy is kept with your order."}</p>
            </div>
          ) : null}
          <button type="submit" className={`${buttonClass} min-h-13 text-base`}>
            {onRequest
              ? (fr ? "Demander à réserver" : "Request to book")
              : fr ? `Réserver et payer ${money(check.quote.subtotalCents)}${taxOn ? " + TVH" : ""}` : `Book and pay ${money(check.quote.subtotalCents)}${taxOn ? " + HST" : ""}`}
          </button>
          {!onRequest ? (
            <button type="submit" formAction={addToCartAction} name="kind" value="rent" className="min-h-11 rounded-lg border border-line-strong px-4 font-semibold text-ink hover:border-ink">
              {fr ? "Ajouter au panier (pour payer avec d'autres articles)" : "Add to cart (pay together with other items)"}
            </button>
          ) : null}
          <p className="text-xs text-zinc-500">
            {onRequest
              ? (fr
                ? "Rien à payer maintenant. Le vendeur a 24 heures pour accepter; vous payez ensuite par Stripe. Les dates sont retenues pendant ce temps."
                : "Nothing to pay now. The vendor has 24 hours to accept; then you pay with Stripe. Your dates are held meanwhile.")
              : (fr ? "Paiement sécurisé par Stripe. Les dates sont retenues pendant 30 minutes." : "Secure payment by Stripe. Your dates are held for 30 minutes.")}
            {sandbox ? (fr ? " Mode test : utilisez la carte 4242 4242 4242 4242." : " Test mode: use card 4242 4242 4242 4242.") : null}
          </p>
        </form>
      ) : null}

      {!bookable ? (
        <p className="text-sm text-zinc-600">
          {fr ? "La réservation en ligne arrive bientôt." : "Online booking opens soon."}
        </p>
      ) : null}
    </section>
  );
}
