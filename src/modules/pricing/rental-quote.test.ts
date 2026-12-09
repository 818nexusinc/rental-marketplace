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

  it("rejects bad or out-of-range dates", () => {
    expect(() => quoteRental(offer, "2027-01-02", "2027-01-02")).toThrow(RentalQuoteError);
    expect(() => quoteRental({ ...offer, minRentalDays: 3 }, "2027-01-01", "2027-01-02")).toThrow("below_minimum");
    expect(() => quoteRental(offer, "2027-01-01", "2027-03-01")).toThrow("above_maximum");
  });
});
