import { describe, expect, it } from "vitest";
import { addDays, checkRentalDates, todayInMoncton } from "./dates";

const terms = { daily_rate_cents: 1500, weekly_rate_cents: 8000, deposit_cents: 5000, min_rental_days: 2, max_rental_days: null, cleaning_fee_cents: 500 };
const today = "2026-12-09";

describe("checkRentalDates", () => {
  it("prices valid dates, deposit kept separate", () => {
    const r = checkRentalDates(terms, "2026-12-12", "2026-12-14", today);
    expect(r.kind).toBe("quote");
    if (r.kind === "quote") {
      expect(r.quote.rentalDays).toBe(2);
      expect(r.quote.subtotalCents).toBe(3500);
      expect(r.quote.depositCents).toBe(5000);
    }
  });
  it("uses the weekly price when cheaper", () => {
    const r = checkRentalDates(terms, "2026-12-12", "2026-12-19", today);
    expect(r.kind === "quote" && r.quote.rentalChargeCents).toBe(8000);
  });
  it("explains what's wrong", () => {
    expect(checkRentalDates(terms, undefined, undefined, today)).toEqual({ kind: "none" });
    expect(checkRentalDates(terms, "2026-12-14", "2026-12-12", today)).toEqual({ kind: "error", code: "invalid_dates" });
    expect(checkRentalDates(terms, "2026-12-01", "2026-12-04", today)).toEqual({ kind: "error", code: "in_past" });
    expect(checkRentalDates(terms, "2026-12-12", "2026-12-13", today)).toEqual({ kind: "error", code: "below_minimum" });
    expect(checkRentalDates(terms, "2028-01-01", "2028-01-03", today)).toEqual({ kind: "error", code: "too_far" });
    expect(checkRentalDates(terms, "12/12/2026", "2026-12-14", today)).toEqual({ kind: "error", code: "invalid_dates" });
  });
});

describe("dates", () => {
  it("uses Atlantic time for today", () => {
    expect(todayInMoncton(new Date("2026-12-09T03:30:00Z"))).toBe("2026-12-08");
    expect(todayInMoncton(new Date("2026-12-09T04:30:00Z"))).toBe("2026-12-09");
  });
  it("adds days across months", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});
