import { quoteRental, RentalQuoteError, type PricingExtras, type RentalQuote } from "@/modules/pricing/rental-quote";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in New Brunswick (Atlantic time), as YYYY-MM-DD. */
export function todayInMoncton(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface RentalTerms {
  daily_rate_cents: number | null;
  weekly_rate_cents: number | null;
  deposit_cents: number | null;
  min_rental_days: number | null;
  max_rental_days: number | null;
  cleaning_fee_cents: number | null;
}

export type DateCheck =
  | { kind: "none" }
  | { kind: "error"; code: "invalid_dates" | "in_past" | "too_far" | "below_minimum" | "above_maximum" | "closed_day" }
  | { kind: "quote"; start: string; end: string; quote: RentalQuote };

/**
 * Validates the dates a customer picked (pick-up day to return day) and prices them with the
 * deterministic rental quote. Availability is checked separately against the database.
 */
export function checkRentalDates(terms: RentalTerms, start: string | undefined, end: string | undefined, today: string,
  extras: PricingExtras & { monthlyRateCents?: number | null } = {}): DateCheck {
  if (!start && !end) return { kind: "none" };
  if (!start || !end || !ISO_DATE.test(start) || !ISO_DATE.test(end) || end <= start) return { kind: "error", code: "invalid_dates" };
  if (start < today) return { kind: "error", code: "in_past" };
  if (start > addDays(today, 365)) return { kind: "error", code: "too_far" };
  if (terms.daily_rate_cents == null) return { kind: "error", code: "invalid_dates" };
  // Pick-up and return happen on days the store is open.
  const closed = new Set(extras.closedDates ?? []);
  if (closed.has(start) || closed.has(end)) return { kind: "error", code: "closed_day" };
  try {
    const quote = quoteRental({
      dailyRateCents: terms.daily_rate_cents,
      weeklyRateCents: terms.weekly_rate_cents,
      monthlyRateCents: extras.monthlyRateCents ?? null,
      minRentalDays: terms.min_rental_days ?? 1,
      maxRentalDays: terms.max_rental_days,
      cleaningFeeCents: terms.cleaning_fee_cents ?? 0,
      depositCents: terms.deposit_cents ?? 0,
    }, start, end, extras);
    return { kind: "quote", start, end, quote };
  } catch (e) {
    if (e instanceof RentalQuoteError) return { kind: "error", code: e.code };
    throw e;
  }
}
