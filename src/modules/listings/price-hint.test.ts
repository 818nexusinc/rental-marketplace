import { describe, expect, it } from "vitest";
import { priceRange } from "./price-hint";

describe("price range", () => {
  it("needs at least 3 prices", () => expect(priceRange([1000, 2000])).toBeNull());
  it("gives the middle half, rounded to dollars", () => {
    expect(priceRange([1000, 2000, 3000, 4000, 50000])).toEqual({ low: 2000, high: 4000, count: 5 });
  });
  it("ignores free and broken values", () => expect(priceRange([0, NaN, 1500, 2500, 3550])?.count).toBe(3));
});
