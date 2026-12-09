import { describe, expect, it } from "vitest";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { checkStripeKey, payoutStateFromAccount } from "./stripe-mode";

describe("checkStripeKey", () => {
  it("only accepts test keys in sandbox and live keys in production", () => {
    expect(checkStripeKey("sandbox", "sk_test_abc")).toBe("sk_test_abc");
    expect(checkStripeKey("sandbox", "rk_test_abc")).toBe("rk_test_abc");
    expect(() => checkStripeKey("sandbox", "sk_live_abc")).toThrow(IntegrationUnavailableError);
    expect(() => checkStripeKey("production", "sk_test_abc")).toThrow(/live Stripe key/);
    expect(() => checkStripeKey("sandbox", undefined)).toThrow(/not set/);
  });
});

describe("payoutStateFromAccount", () => {
  const withStatus = (status: string, deadline?: string) => ({
    configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status } } } } },
    requirements: deadline ? { summary: { minimum_deadline: { status: deadline } } } : {},
  });

  it("enables payouts only when stripe_transfers is active", () => {
    expect(payoutStateFromAccount(withStatus("active"))).toEqual({ status: "active", detailsDue: false, payoutsEnabled: true });
    expect(payoutStateFromAccount(withStatus("restricted", "currently_due"))).toEqual({ status: "restricted", detailsDue: true, payoutsEnabled: false });
  });

  it("treats a missing or unknown capability as pending", () => {
    expect(payoutStateFromAccount({}).status).toBe("pending");
    expect(payoutStateFromAccount(withStatus("something_new")).payoutsEnabled).toBe(false);
  });

  it("only flags currently or past due requirements", () => {
    expect(payoutStateFromAccount(withStatus("active", "eventually_due")).detailsDue).toBe(false);
    expect(payoutStateFromAccount(withStatus("active", "past_due")).detailsDue).toBe(true);
  });
});
