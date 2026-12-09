import { describe, expect, it } from "vitest";
import { homeAddressSchema, normalizePostalCode } from "./address-schema";

describe("home address", () => {
  it("normalises Canadian postal codes and rejects others", () => {
    expect(normalizePostalCode("e1c4b2")).toBe("E1C 4B2");
    expect(normalizePostalCode(" E1C 4B2 ")).toBe("E1C 4B2");
    expect(normalizePostalCode("D1C 4B2")).toBeNull();
    expect(normalizePostalCode("90210")).toBeNull();
  });
  it("validates the whole address", () => {
    const ok = homeAddressSchema.safeParse({ line1: " 12 Main St ", line2: "", city: "Moncton", province: "NB", postalCode: "e1c 4b2" });
    expect(ok.success && ok.data).toEqual({ line1: "12 Main St", line2: "", city: "Moncton", province: "NB", postalCode: "E1C 4B2" });
    expect(homeAddressSchema.safeParse({ line1: "12 Main St", city: "Moncton", province: "XX", postalCode: "E1C 4B2" }).success).toBe(false);
    expect(homeAddressSchema.safeParse({ line1: "12 Main St", city: "Moncton", province: "NB", postalCode: "12345" }).success).toBe(false);
  });
});
