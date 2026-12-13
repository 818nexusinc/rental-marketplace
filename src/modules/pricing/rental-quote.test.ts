import { describe, expect, it } from "vitest";
import { quoteRental, RentalQuoteError } from "./rental-quote";

const offer = { dailyRateCents: 5000, weeklyRateCents: 25000, minRentalDays: 1, maxRentalDays: 30, cleaningFeeCents: 1500, depositCents: 20000 };

describe("quoteRental", () => {
  it("charges daily for short rentals", () => {
    const q = quoteRental(offer, "2027-01-08", "2027-01-10");
    expect(q).toMatchObject({ rentalDays: 2, rentalChargeCents: 10000, subtotalCents: 11500, depositCents: 20000 });
  });

  it("uses the weekly rate when cheaper", () => {
    const q = quoteRental(offer, "2027-01-01", "2027-01-09"); // 8 days
    expect(q).toMatchObject({ weeks: 1, extraDays: 1, rentalChargeCents: 30000 });
  });

  it("caps leftover days at one more week", () => {
    const q = quoteRental(offer, "2027-01-01", "2027-01-14"); // 13 days = 1 week + 6 days, capped
    expect(q.rentalChargeCents).toBe(50000);
  });

  it("keeps the deposit out of the subtotal", () => {
    const q = quoteRental(offer, "2027-01-01", "2027-01-02");
    expect(q.subtotalCents).toBe(6500);
  });

  it("uses a monthly rate when cheaper, filling the rest by week/day", () => {
    const q = quoteRental({ ...offer, maxRentalDays: 90, monthlyRateCents: 80000 }, "2027-01-01", "2027-02-03"); // 33 days
    expect(q).toMatchObject({ months: 1, extraDays: 3, rentalChargeCents: 95000 });
  });

  it("applies the biggest duration discount reached", () => {
    const q = quoteRental(offer, "2027-01-01", "2027-01-04", { durationDiscounts: [{ minDays: 3, percent: 10 }, { minDays: 7, percent: 20 }] });
    expect(q.rentalChargeCents).toBe(13500); // 3 days x $50 = $150, -10%
    expect(q.lines.at(-1)).toMatchObject({ label: "3+ days (-10%)", cents: -1500 });
  });

  it("adds seasonal changes for the days they cover", () => {
    // 2 days, one inside a +50% rule
    const q = quoteRental(offer, "2027-07-01", "2027-07-03", { priceRules: [{ name: "Canada Day", start: "2027-07-01", end: "2027-07-01", percent: 50 }] });
    expect(q.rentalChargeCents).toBe(12500);
  });

  it("doesn't charge closed days when the store says so", () => {
    const q = quoteRental(offer, "2027-01-01", "2027-01-04", { closedDates: ["2027-01-02"], skipClosedDays: true });
    expect(q).toMatchObject({ rentalDays: 3, chargedDays: 2, rentalChargeCents: 10000 });
    expect(quoteRental(offer, "2027-01-01", "2027-01-04", { closedDates: ["2027-01-02"] }).chargedDays).toBe(3);
  });

  it("rejects bad or out-of-range dates", () => {
    expect(() => quoteRental(offer, "2027-01-02", "2027-01-02")).toThrow(RentalQuoteError);
    expect(() => quoteRental({ ...offer, minRentalDays: 3 }, "2027-01-01", "2027-01-02")).toThrow("below_minimum");
    expect(() => quoteRental(offer, "2027-01-01", "2027-03-01")).toThrow("above_maximum");
  });
});
