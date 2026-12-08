/**
 * Deterministic rental pricing (spec §33). Same inputs always give the same quote, and the
 * quote is stored as a price snapshot on the order item. AI may suggest prices, never set them.
 */

export interface RentalOfferPricing {
  dailyRateCents: number;
  weeklyRateCents?: number | null;
  minRentalDays: number;
  maxRentalDays?: number | null;
  cleaningFeeCents: number;
  depositCents: number;
}

export interface RentalQuote {
  rentalDays: number;
  weeks: number;
  extraDays: number;
  rentalChargeCents: number;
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

export function quoteRental(offer: RentalOfferPricing, startDate: string, endDate: string): RentalQuote {
  const rentalDays = rentalDaysBetween(startDate, endDate);
  if (rentalDays < offer.minRentalDays) throw new RentalQuoteError("below_minimum");
  if (offer.maxRentalDays != null && rentalDays > offer.maxRentalDays) throw new RentalQuoteError("above_maximum");

  let weeks = 0;
  let extraDays = rentalDays;
  let rentalChargeCents = rentalDays * offer.dailyRateCents;

  if (offer.weeklyRateCents != null) {
    weeks = Math.floor(rentalDays / 7);
    extraDays = rentalDays % 7;
    // Leftover days never cost more than one more week.
    const extraCents = Math.min(extraDays * offer.dailyRateCents, offer.weeklyRateCents);
    const weeklyTotal = weeks * offer.weeklyRateCents + extraCents;
    if (weeklyTotal < rentalChargeCents) {
      rentalChargeCents = weeklyTotal;
    } else {
      weeks = 0;
      extraDays = rentalDays;
    }
  }

  return {
    rentalDays,
    weeks,
    extraDays,
    rentalChargeCents,
    cleaningFeeCents: offer.cleaningFeeCents,
    subtotalCents: rentalChargeCents + offer.cleaningFeeCents,
    depositCents: offer.depositCents,
  };
}
