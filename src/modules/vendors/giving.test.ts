import { describe, expect, it } from "vitest";
import { onboardingSchema } from "./onboarding-schema";
import { giverHandle, giverOnboardingInput } from "./giving";

describe("giving without a store", () => {
  it("makes a valid store link from the person's name", () => {
    expect(giverHandle("Dolly É.", () => 0.5)).toMatch(/^dolly-e-[0-9a-z]{4}$/);
    expect(giverHandle("!!", () => 0)).toBe("giver-0000");
  });
  it("sets up a personal store that only gives, with no delivery", () => {
    const r = onboardingSchema.safeParse(giverOnboardingInput(
      { displayName: "Dolly", line1: "12 Main St", line2: "", city: "Moncton", postalCode: "E1C 4B6" }, giverHandle("Dolly")));
    expect(r.success).toBe(true);
    if (r.success) expect([r.data.kind, r.data.rents, r.data.sells, r.data.offersDelivery]).toEqual(["individual", false, true, false]);
  });
  it("keeps the pilot's New Brunswick rule", () => {
    const r = onboardingSchema.safeParse(giverOnboardingInput(
      { displayName: "Dolly", line1: "12 Main St", line2: "", city: "Halifax", postalCode: "B3H 1A1" }, "dolly-abcd"));
    expect(r.success).toBe(false);
  });
});
