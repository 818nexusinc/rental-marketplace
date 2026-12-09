import { describe, expect, it } from "vitest";
import { bpsOf, orderSplit } from "./commission";

describe("commission", () => {
  it("takes 10% from the vendor and nothing from the customer", () => {
    expect(orderSplit(10000)).toEqual({ commissionCents: 1000, customerFeeCents: 0, chargeCents: 10000, vendorPayoutCents: 9000 });
  });
  it("rounds half a cent up", () => {
    expect(bpsOf(2345, 1000)).toBe(235);
    expect(bpsOf(2344, 1000)).toBe(234);
    expect(orderSplit(5).vendorPayoutCents + orderSplit(5).commissionCents).toBe(5);
  });
});
