import { describe, expect, it } from "vitest";
import { paymentReference, stripePaymentIntentId } from "./reference";

describe("payment references", () => {
  it("keeps single orders on the bare payment intent", () => {
    expect(paymentReference("pi_123", "RM-ABCDEF0123", false)).toBe("pi_123");
    expect(stripePaymentIntentId("pi_123")).toBe("pi_123");
  });
  it("gives each order paid together its own reference and recovers the payment intent", () => {
    const ref = paymentReference("pi_123", "RM-ABCDEF0123", true);
    expect(ref).toBe("pi_123/RM-ABCDEF0123");
    expect(stripePaymentIntentId(ref)).toBe("pi_123");
  });
});
