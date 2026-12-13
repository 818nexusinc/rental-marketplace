import { describe, expect, it } from "vitest";
import { bulkDiscount } from "./bulk";

describe("bulkDiscount", () => {
  const tiers = [{ minQty: 5, percent: 10 }, { minQty: 10, percent: 15 }];
  it("applies the biggest tier reached", () => {
    expect(bulkDiscount(10000, 4, tiers)).toEqual({ percent: 0, cents: 0 });
    expect(bulkDiscount(10000, 5, tiers)).toEqual({ percent: 10, cents: 1000 });
    expect(bulkDiscount(10000, 12, tiers)).toEqual({ percent: 15, cents: 1500 });
  });
});
