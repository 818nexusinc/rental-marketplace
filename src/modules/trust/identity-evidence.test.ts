import { describe, expect, it } from "vitest";
import { ageOn, evidenceFrom } from "./identity-evidence";

describe("identity evidence", () => {
  const today = new Date(Date.UTC(2026, 11, 9));
  it("computes age around the birthday", () => {
    expect(ageOn({ year: 2008, month: 12, day: 9 }, today)).toBe(18);
    expect(ageOn({ year: 2008, month: 12, day: 10 }, today)).toBe(17);
    expect(ageOn(null, today)).toBeNull();
  });
  it("keeps only age flag, province and country", () => {
    const e = evidenceFrom({ dob: { year: 1990, month: 1, day: 1 }, address: { state: "NB", country: "CA" } }, today);
    expect(e).toEqual({ source: "stripe_identity", age_over_18: true, address_province: "NB", address_country: "CA" });
    expect(JSON.stringify(e)).not.toContain("1990");
  });
  it("treats a missing date of birth as not verified over 18", () => {
    expect(evidenceFrom({}, today).age_over_18).toBe(false);
  });
});
