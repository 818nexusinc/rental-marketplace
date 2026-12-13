/**
 * Deterministic rental pricing (spec §33). Same inputs always give the same quote, and the
 * quote is stored as a price snapshot on the order item. AI may suggest prices, never set them.
 */

export interface RentalOfferPricing {
  dailyRateCents: number;
  weeklyRateCents?: number | null;
  /** Price for 30 days. Unpriced durations are filled from the cheapest mix of month/week/day. */
  monthlyRateCents?: number | null;
  minRentalDays: number;
  maxRentalDays?: number | null;
  cleaningFeeCents: number;
  depositCents: number;
}

/** Store pricing rules that apply on top of the listing's rates (all optional). */
export interface PricingExtras {
  /** Longer rentals cost less: the biggest tier reached applies, e.g. [{minDays: 7, percent: 10}]. */
  durationDiscounts?: { minDays: number; percent: number }[];
  /** Days the store is closed (YYYY-MM-DD). When `skipClosedDays`, they aren't charged. */
  closedDates?: string[];
  skipClosedDays?: boolean;
  /** Seasonal changes: +25 = 25% more on those days, -10 = 10% less. Overlaps add up. */
  priceRules?: { name: string; start: string; end: string; percent: number }[];
}

/** One line of the price breakdown; `fr` is the same line in French. */
export interface PriceLine { label: string; fr: string; cents: number }

export interface RentalQuote {
  rentalDays: number;
  /** Days actually charged (rental days minus closed days the store doesn't charge for). */
  chargedDays: number;
  months: number;
  weeks: number;
  extraDays: number;
  /** Rental charge after seasonal changes and duration discounts. */
  rentalChargeCents: number;
  /** How the rental charge was reached, for the customer and the order snapshot. */
  lines: PriceLine[];
  cleaningFeeCents: number;
  /** Taxable subtotal before tax. The deposit is never part of it. */
  subtotalCents: number;
  /** Refundable security deposit: an authorization hold, not a charge and not insurance. */
  depositCents: number;
}

export class RentalQuoteError extends Error {
  constructor(public readonly code: "invalid_dates" | "below_minimum" | "above_maximum") {
    super(code);
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Rental days between two calendar dates (end exclusive), e.g. Fri -> Sun = 2 days. */
export function rentalDaysBetween(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    throw new RentalQuoteError("invalid_dates");
  }
  return Math.round((end - start) / MS_PER_DAY);
}

/** Each rental day (YYYY-MM-DD), pick-up day included, return day excluded. */
export function rentalDates(startDate: string, endDate: string): string[] {
  const days = rentalDaysBetween(startDate, endDate);
  const start = Date.parse(`${startDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(start + i * MS_PER_DAY).toISOString().slice(0, 10));
}

interface Cover { cents: number; months: number; weeks: number; extra: number }

/** Cheapest way to cover `days` with the rates given: months of 30 days, weeks, then days. */
export function bestCharge(days: number, daily: number, weekly?: number | null, monthly?: number | null): Cover {
  const byWeek = (d: number): Cover => {
    const plain = { cents: d * daily, months: 0, weeks: 0, extra: d };
    if (weekly == null) return plain;
    const w = Math.floor(d / 7);
    const extra = d % 7;
    // Leftover days never cost more than one more week.
    const extraAsWeek = extra * daily > weekly;
    const cents = w * weekly + (extraAsWeek ? weekly : extra * daily);
    return cents < plain.cents ? { cents, months: 0, weeks: w + (extraAsWeek ? 1 : 0), extra: extraAsWeek ? 0 : extra } : plain;
  };
  const best = byWeek(days);
  if (monthly == null || days < 1) return best;
  const m = Math.floor(days / 30);
  const rest = byWeek(days % 30);
  const restAsMonth = rest.cents > monthly;
  const withMonths: Cover = restAsMonth
    ? { cents: (m + 1) * monthly, months: m + 1, weeks: 0, extra: 0 }
    : { cents: m * monthly + rest.cents, months: m, weeks: rest.weeks, extra: rest.extra };
  return withMonths.cents < best.cents ? withMonths : best;
}

export function quoteRental(offer: RentalOfferPricing, startDate: string, endDate: string, extras: PricingExtras = {}): RentalQuote {
  const rentalDays = rentalDaysBetween(startDate, endDate);
  if (rentalDays < offer.minRentalDays) throw new RentalQuoteError("below_minimum");
  if (offer.maxRentalDays != null && rentalDays > offer.maxRentalDays) throw new RentalQuoteError("above_maximum");

  const days = rentalDates(startDate, endDate);
  const closed = new Set(extras.skipClosedDays ? extras.closedDates ?? [] : []);
  const open = days.filter((d) => !closed.has(d));
  const chargedDays = Math.max(1, open.length); // at least one day is always charged
  const chargedList = open.length ? open : days.slice(0, 1);
  const base = bestCharge(chargedDays, offer.dailyRateCents, offer.weeklyRateCents, offer.monthlyRateCents);
  const lines: PriceLine[] = [{ ...describeBase(base, chargedDays), cents: base.cents }];

  // Seasonal changes: the share of charged days inside each rule, times its percent.
  let seasonal = 0;
  for (const rule of extras.priceRules ?? []) {
    const inside = chargedList.filter((d) => d >= rule.start && d <= rule.end).length;
    if (!inside || !rule.percent) continue;
    const cents = Math.round((base.cents * inside * rule.percent) / (chargedDays * 100));
    const pct = `${rule.percent > 0 ? "+" : ""}${rule.percent}%`;
    if (cents) { seasonal += cents; lines.push({ label: `${rule.name} (${pct})`, fr: `${rule.name} (${pct.replace(".", ",")})`, cents }); }
  }
  let rentalChargeCents = Math.max(0, base.cents + seasonal);

  const tier = (extras.durationDiscounts ?? []).filter((t) => rentalDays >= t.minDays && t.percent > 0 && t.percent < 100)
    .sort((a, b) => b.percent - a.percent)[0];
  if (tier) {
    const off = Math.round((rentalChargeCents * tier.percent) / 100);
    lines.push({ label: `${tier.minDays}+ days (-${tier.percent}%)`, fr: `${tier.minDays} jours et plus (-${tier.percent} %)`, cents: -off });
    rentalChargeCents -= off;
  }
  if (open.length < days.length) lines.push({ label: `${days.length - open.length} closed day(s) not charged`, fr: `${days.length - open.length} jour(s) de fermeture non facturé(s)`, cents: 0 });

  return {
    rentalDays,
    chargedDays,
    months: base.months,
    weeks: base.weeks,
    extraDays: base.extra,
    rentalChargeCents,
    lines,
    cleaningFeeCents: offer.cleaningFeeCents,
    subtotalCents: rentalChargeCents + offer.cleaningFeeCents,
    depositCents: offer.depositCents,
  };
}

function describeBase(b: { months: number; weeks: number; extra: number }, days: number): { label: string; fr: string } {
  const en = [b.months && `${b.months} month${b.months > 1 ? "s" : ""}`, b.weeks && `${b.weeks} week${b.weeks > 1 ? "s" : ""}`, b.extra && `${b.extra} day${b.extra > 1 ? "s" : ""}`].filter(Boolean);
  const fr = [b.months && `${b.months} mois`, b.weeks && `${b.weeks} sem.`, b.extra && `${b.extra} j`].filter(Boolean);
  return { label: `Rental: ${en.length ? en.join(" + ") : `${days} days`}`, fr: `Location : ${fr.length ? fr.join(" + ") : `${days} j`}` };
}
