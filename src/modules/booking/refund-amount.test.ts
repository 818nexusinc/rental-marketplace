import { describe, expect, it } from "vitest";
import { dollarsToCents } from "./refund-amount";

describe("dollarsToCents", () => {
  it("reads common ways of writing dollars", () => {
    expect(dollarsToCents("12")).toBe(1200);
    expect(dollarsToCents("12.5")).toBe(1250);
    expect(dollarsToCents("12,50")).toBe(1250);
    expect(dollarsToCents(" $0.99 ")).toBe(99);
  });
  it("rejects nonsense, zero and fractions of a cent", () => {
    for (const bad of ["", "0", "0.00", "-5", "1.234", "abc", "1e3", "12.5.0"]) expect(dollarsToCents(bad)).toBeNull();
  });
});
