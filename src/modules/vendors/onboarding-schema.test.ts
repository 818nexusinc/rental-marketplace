import { describe, expect, it } from "vitest";
import { businessModels, onboardingSchema } from "./onboarding-schema";

const valid = {
  kind: "individual", displayName: "Dieppe Tools", handle: "Dieppe Tools!", rents: true, sells: false,
  line1: "12 Rue Champlain", city: "Dieppe", province: "NB", postalCode: "E1A 1N4", offersDelivery: false,
};

describe("onboardingSchema", () => {
  it("accepts an individual NB vendor and normalizes the handle", () => {
    const r = onboardingSchema.parse(valid);
    expect(r.handle).toBe("dieppe-tools");
    expect(r.legalName).toBe("");
  });
  it("requires a legal name for businesses", () => {
    const r = onboardingSchema.safeParse({ ...valid, kind: "incorporated" });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === "legalName")).toBe(true);
  });
  it("rejects non-NB postal codes and provinces", () => {
    expect(onboardingSchema.safeParse({ ...valid, postalCode: "M5V 2T6" }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, province: "ON" }).success).toBe(false);
  });
  it("needs rent or sell, and a radius when delivering", () => {
    expect(onboardingSchema.safeParse({ ...valid, rents: false }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, offersDelivery: true }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, offersDelivery: true, deliveryRadiusKm: "25" }).success).toBe(true);
  });
  it("maps rent/sell to business models", () => {
    expect(businessModels({ rents: true, sells: true })).toEqual(["hybrid"]);
    expect(businessModels({ rents: false, sells: true })).toEqual(["retail"]);
  });
});
