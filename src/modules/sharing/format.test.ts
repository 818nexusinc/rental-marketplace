import { describe, expect, it } from "vitest";
import { badgeLabels, formatCad, isGiveaway, offerLabels, pickLocale } from "./format";

describe("format helpers", () => {
  it("formats CAD in both languages", () => {
    expect(formatCad(1200)).toBe("$12.00");
    expect(formatCad(1200, "fr-CA").replace(/\s/g, " ")).toBe("12,00 $");
  });
  it("picks French from the param or browser", () => {
    expect(pickLocale("fr-CA,fr;q=0.9,en;q=0.8")).toBe("fr-CA");
    expect(pickLocale("en-US", "fr")).toBe("fr-CA");
    expect(pickLocale(null)).toBe("en-CA");
  });
  it("lets the header switch override the browser, and a ?lang link override both", () => {
    expect(pickLocale("en-US", null, "fr")).toBe("fr-CA");
    expect(pickLocale("fr-CA", null, "en")).toBe("en-CA");
    expect(pickLocale("en-US", "en", "fr")).toBe("en-CA");
    expect(pickLocale("fr-CA", null, "garbage")).toBe("fr-CA");
  });
  it("never shows address badges publicly", () => {
    expect(badgeLabels(["address", "identity_document"], "en-CA")).toEqual(["ID verified"]);
  });

  it("labels giveaways as free, never $0", () => {
    expect(isGiveaway({ sale_price_cents: 0 })).toBe(true);
    expect(isGiveaway({ sale_price_cents: null })).toBe(false);
    expect(offerLabels({ daily_rate_cents: null, sale_price_cents: 0 }, "en-CA")).toBe("Free (giveaway)");
    expect(offerLabels({ daily_rate_cents: null, sale_price_cents: 0 }, "fr-CA")).toBe("Gratuit (à donner)");
    expect(offerLabels({ daily_rate_cents: 1000, sale_price_cents: 4000 }, "en-CA", true)).toMatch(/\/day · Buy/);
  });
});
