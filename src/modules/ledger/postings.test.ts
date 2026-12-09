import { describe, expect, it } from "vitest";
import { ACCOUNTS, assertBalanced, postPaymentCaptured, reverse } from "./postings";

describe("postPaymentCaptured", () => {
  const capture = {
    vendorLines: [
      { organizationId: "org-a", offerType: "rent" as const, amountCents: 11_500, commissionCents: 1_380, deliveryFeeCents: 2_000 },
      { organizationId: "org-b", offerType: "sale" as const, amountCents: 40_000, commissionCents: 4_800, deliveryFeeCents: 0 },
    ],
    gstHstCents: 6_955,
    pstQstCents: 0,
  };

  it("balances and books commission as revenue, vendor share as payable", () => {
    const lines = postPaymentCaptured(capture);
    expect(() => assertBalanced(lines)).not.toThrow();
    expect(lines[0]).toMatchObject({ accountCode: ACCOUNTS.stripeBalance, debitCents: 60_455 });
    expect(lines.find((l) => l.accountCode === ACCOUNTS.rentalCommission)?.creditCents).toBe(1_380);
    expect(lines.find((l) => l.organizationId === "org-a" && l.accountCode === ACCOUNTS.vendorPayables)?.creditCents).toBe(12_120);
    expect(lines.find((l) => l.accountCode === ACCOUNTS.gstHstPayable)?.creditCents).toBe(6_955);
  });

  it("never posts deposits as part of a payment", () => {
    expect(postPaymentCaptured(capture).some((l) => l.accountCode === ACCOUNTS.depositsHeld)).toBe(false);
  });

  it("reverses into a balanced mirror", () => {
    const r = reverse(postPaymentCaptured(capture));
    expect(() => assertBalanced(r)).not.toThrow();
    expect(r[0].creditCents).toBe(60_455);
  });

  it("rejects unbalanced or fractional lines", () => {
    expect(() => assertBalanced([{ accountCode: "1000", debitCents: 10, creditCents: 0 }])).toThrow("unbalanced");
    expect(() => assertBalanced([{ accountCode: "1000", debitCents: 1.5, creditCents: 0 }])).toThrow("integer");
  });
});
