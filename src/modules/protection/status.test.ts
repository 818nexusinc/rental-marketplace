import { describe, expect, it } from "vitest";
import { summarizeProtection } from "./status";

describe("summarizeProtection", () => {
  it("never says insured without a confirmed policy", () => {
    const s = summarizeProtection({ insuranceStatus: "coverage_active", hasSecurityDeposit: false });
    expect(s.isInsured).toBe(false);
    expect(s.insuranceLabel).toMatch(/pending/);
  });

  it("says insured only when confirmed", () => {
    const s = summarizeProtection({ insuranceStatus: "coverage_active", coverageConfirmedAt: "2027-01-01T00:00:00Z", insurancePolicyRef: "P-1", hasSecurityDeposit: false });
    expect(s.isInsured).toBe(true);
  });

  it("describes a deposit as not insurance", () => {
    const s = summarizeProtection({ insuranceStatus: "unavailable", hasSecurityDeposit: true, depositCents: 20000 });
    expect(s.depositLabel).toContain("not insurance");
    expect(s.depositLabel).toContain("$200.00");
    expect(s.disclaimer).toMatch(/not insured/);
  });
});
