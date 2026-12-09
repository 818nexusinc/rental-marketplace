import { io } from "next/cache";
import { buttonClass, inputClass } from "@/components/form";
import { addDays, checkRentalDates, todayInMoncton, type DateCheck } from "@/modules/booking/dates";
import { availableForRange, getAvailability, type DayAvailability } from "@/modules/booking/availability";
import { formatCad, type Locale } from "@/modules/sharing/format";
import type { PublicListing } from "@/modules/sharing/queries";

const CALENDAR_DAYS = 56;

const ERRORS: Record<Exclude<DateCheck, { kind: "none" | "quote" }>["code"], { en: string; fr: string }> = {
  invalid_dates: { en: "Choose a pick-up day and a later return day.", fr: "Choisissez une date de prise en charge et une date de retour ultérieure." },
  in_past: { en: "The pick-up day has already passed.", fr: "La date de prise en charge est déjà passée." },
  too_far: { en: "Bookings open up to a year ahead.", fr: "Les réservations sont possibles jusqu'à un an à l'avance." },
  below_minimum: { en: "This item has a minimum rental period.", fr: "Cet article a une durée de location minimale." },
  above_maximum: { en: "That's longer than this item can be rented for.", fr: "C'est plus long que la durée maximale de location." },
};

function Calendar({ days, locale }: { days: DayAvailability[]; locale: Locale }) {
  const fr = locale === "fr-CA";
  const first = days[0] ? new Date(`${days[0].day}T00:00:00Z`).getUTCDay() : 0;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const headers = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(Date.UTC(2026, 10, 1 + i)))); // Nov 1 2026 is a Sunday
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-zinc-500" aria-hidden="true">
        {headers.map((h, i) => <span key={i}>{h}</span>)}
      </div>
      <ul className="grid grid-cols-7 gap-1 text-center text-xs" aria-label={fr ? "Disponibilité" : "Availability"}>
        {Array.from({ length: first }, (_, i) => <li key={`pad${i}`} aria-hidden="true" />)}
        {days.map((d) => {
          const date = new Date(`${d.day}T00:00:00Z`);
          const free = d.available > 0;
          const label = `${month.format(date)}: ${free ? (fr ? "disponible" : "available") : (fr ? "complet" : "booked")}`;
          return (
            <li key={d.day} title={label} aria-label={label}
              className={`rounded py-1.5 ${free ? "bg-emerald-50 text-emerald-900" : "bg-zinc-100 text-zinc-400 line-through"}`}>
              {date.getUTCDate()}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-zinc-500">
        {fr ? "En vert : disponible. Barré : complet." : "Green: available. Crossed out: booked."}
      </p>
    </div>
  );
}

export async function RentalDates({ listing, locale, start, end, lang }: {
  listing: PublicListing; locale: Locale; start?: string; end?: string; lang: string | null;
}) {
  const fr = locale === "fr-CA";
  await io(); // "today" is per request, never part of the cached shell
  const today = todayInMoncton();
  const check = checkRentalDates(listing, start, end, today);
  const calendar = await getAvailability(listing.share_code, today, CALENDAR_DAYS);

  let free: number | null = null;
  if (check.kind === "quote") {
    const span = Math.round((Date.parse(check.end) - Date.parse(check.start)) / 86_400_000);
    const days = check.end <= addDays(today, CALENDAR_DAYS) ? calendar : await getAvailability(listing.share_code, check.start, Math.min(span, 120));
    free = span <= 120 ? availableForRange(days, check.start, check.end) : null;
  }
  const money = (c: number) => formatCad(c, locale);

  return (
    <section aria-labelledby="dates" className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4">
      <h2 id="dates" className="font-semibold text-zinc-900">{fr ? "Vérifier les dates" : "Check dates"}</h2>
      {calendar.length ? <Calendar days={calendar} locale={locale} /> : null}

      <form method="get" className="grid grid-cols-2 gap-3" action="#dates">
        {lang ? <input type="hidden" name="lang" value={lang} /> : null}
        <div className="flex flex-col gap-1">
          <label htmlFor="start" className="text-sm font-medium text-zinc-900">{fr ? "Prise en charge" : "Pick up"}</label>
          <input id="start" name="start" type="date" min={today} max={addDays(today, 365)} defaultValue={start} required className={inputClass} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="end" className="text-sm font-medium text-zinc-900">{fr ? "Retour" : "Return"}</label>
          <input id="end" name="end" type="date" min={addDays(today, 1)} defaultValue={end} required className={inputClass} />
        </div>
        <button type="submit" className={`${buttonClass} col-span-2`}>{fr ? "Voir le prix" : "See price"}</button>
      </form>

      {listing.min_rental_days && listing.min_rental_days > 1 ? (
        <p className="text-xs text-zinc-500">{fr ? `Minimum ${listing.min_rental_days} jours.` : `Minimum ${listing.min_rental_days} days.`}</p>
      ) : null}

      {check.kind === "error" ? (
        <p role="alert" className="text-sm text-red-700">{fr ? ERRORS[check.code].fr : ERRORS[check.code].en}</p>
      ) : null}

      {check.kind === "quote" ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className={`text-sm font-medium ${free ? "text-emerald-800" : "text-red-700"}`}>
            {free == null
              ? (fr ? "Disponibilité confirmée à la réservation." : "Availability is confirmed when you book.")
              : free > 0
                ? (fr ? `Disponible (${free} libre${free > 1 ? "s" : ""}).` : `Available (${free} free).`)
                : (fr ? "Déjà réservé à ces dates. Essayez d'autres dates." : "Already booked for those dates. Try other dates.")}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-zinc-600">
              {check.quote.weeks > 0
                ? (fr ? `${check.quote.weeks} sem. + ${check.quote.extraDays} j` : `${check.quote.weeks} wk + ${check.quote.extraDays} day${check.quote.extraDays === 1 ? "" : "s"}`)
                : (fr ? `${check.quote.rentalDays} jours` : `${check.quote.rentalDays} day${check.quote.rentalDays === 1 ? "" : "s"}`)}
            </dt>
            <dd className="text-right tabular-nums">{money(check.quote.rentalChargeCents)}</dd>
            {check.quote.cleaningFeeCents ? (<>
              <dt className="text-zinc-600">{fr ? "Frais de nettoyage" : "Cleaning fee"}</dt>
              <dd className="text-right tabular-nums">{money(check.quote.cleaningFeeCents)}</dd>
            </>) : null}
            <dt className="font-medium text-zinc-900">{fr ? "Sous-total" : "Subtotal"}</dt>
            <dd className="text-right font-medium tabular-nums">{money(check.quote.subtotalCents)}</dd>
            {check.quote.depositCents ? (<>
              <dt className="text-zinc-600">{fr ? "Dépôt remboursable (retenue sur carte, pas une assurance)" : "Refundable deposit (card hold, not insurance)"}</dt>
              <dd className="text-right tabular-nums">{money(check.quote.depositCents)}</dd>
            </>) : null}
          </dl>
          <p className="text-xs text-zinc-500">{fr ? "Taxes calculées au paiement." : "Taxes are calculated at checkout."}</p>
        </div>
      ) : null}

      <p className="text-sm text-zinc-600">
        {fr ? "La réservation en ligne arrive bientôt." : "Online booking opens soon."}
        {listing.booking_mode === "request" ? (fr ? " Le vendeur approuve chaque réservation." : " The vendor approves each booking.") : null}
      </p>
    </section>
  );
}
