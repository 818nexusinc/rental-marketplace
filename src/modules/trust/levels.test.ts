import { describe, expect, it } from "vitest";
import { evaluateCustomerEligibility, requiredCustomerLevel, verificationLevel, type VerificationKind } from "./levels";

const badges = (...kinds: VerificationKind[]) => ({ registered: true, termsAccepted: true, verified: new Set(kinds) });

describe("verificationLevel", () => {
  it("is 0 for guests and unverified email", () => {
    expect(verificationLevel({ registered: false, termsAccepted: false, verified: new Set() })).toBe(0);
    expect(verificationLevel(badges())).toBe(0);
  });
  it("climbs only when every lower level is met", () => {
    expect(verificationLevel(badges("email"))).toBe(1);
    expect(verificationLevel(badges("email", "phone", "address"))).toBe(2);
    expect(verificationLevel(badges("email", "identity_document"))).toBe(1);
    expect(verificationLevel(badges("email", "phone", "address", "identity_document"))).toBe(3);
    expect(verificationLevel(badges("email", "phone", "address", "identity_document", "business", "payout_account"))).toBe(4);
  });
});

describe("requiredCustomerLevel", () => {
  const base = { categoryMinLevel: 1 as const, categoryHighRisk: false };
  it("needs contact verification to rent and ID for valuable rentals", () => {
    expect(requiredCustomerLevel({ ...base, offerType: "rent", valueCents: 10_000 })).toBe(2);
    expect(requiredCustomerLevel({ ...base, offerType: "rent", valueCents: 80_000 })).toBe(3);
  });
  it("lets low-value purchases through at level 1", () => {
    expect(requiredCustomerLevel({ ...base, offerType: "sale", valueCents: 10_000 })).toBe(1);
  });
  it("sends high-risk categories to manual review when under-verified", () => {
    const r = evaluateCustomerEligibility(badges("email"), { ...base, categoryHighRisk: true, offerType: "rent", valueCents: 1 });
    expect(r.outcome).toBe("manual_review");
  });
  it("asks for more verification instead of refusing", () => {
    const r = evaluateCustomerEligibility(badges("email"), { ...base, offerType: "rent", valueCents: 1 });
    expect(r).toMatchObject({ outcome: "request_verification", currentLevel: 1, requiredLevel: 2 });
  });
});
