import { describe, expect, it } from "vitest";
import { planReversals } from "./reversals";

describe("planReversals", () => {
  it("skips stores that aren't paid yet", () => {
    expect(planReversals([{ vendor_order_id: "a", organization_id: "o", vendor_cents: 1800, stripe_transfer_id: null, reversible_cents: null }])).toEqual([]);
  });

  it("reverses a paid store's share", () => {
    expect(planReversals([{ vendor_order_id: "a", organization_id: "o", vendor_cents: 1800, stripe_transfer_id: "tr_1", reversible_cents: 3600 }]))
      .toEqual([{ vendorOrderId: "a", transferId: "tr_1", amountCents: 1800, shortfallCents: 0 }]);
  });

  it("caps at what is left of the transfer and reports the rest", () => {
    expect(planReversals([{ vendor_order_id: "a", organization_id: "o", vendor_cents: 1800, stripe_transfer_id: "tr_1", reversible_cents: 500 }]))
      .toEqual([{ vendorOrderId: "a", transferId: "tr_1", amountCents: 500, shortfallCents: 1300 }]);
  });

  it("ignores a zero share", () => {
    expect(planReversals([{ vendor_order_id: "a", organization_id: "o", vendor_cents: 0, stripe_transfer_id: "tr_1", reversible_cents: 3600 }])).toEqual([]);
  });
});
