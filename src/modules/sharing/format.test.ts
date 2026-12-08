import { describe, expect, it } from "vitest";
import { badgeLabels, formatCad, pickLocale } from "./format";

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
  it("never shows address badges publicly", () => {
    expect(badgeLabels(["address", "identity_document"], "en-CA")).toEqual(["ID verified"]);
  });
});
