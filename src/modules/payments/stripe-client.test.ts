import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { stripeIdentityResults } = await import("./stripe-client");

describe("stripeIdentityResults", () => {
  it("is null without the key", () => expect(stripeIdentityResults({ STRIPE_IDENTITY_MODE: "sandbox" })).toBeNull());
  it("is null when identity is disabled", () => expect(stripeIdentityResults({ STRIPE_IDENTITY_RESULTS_KEY: "rk_test_x" })).toBeNull());
  it("refuses a full secret key", () => expect(() => stripeIdentityResults({ STRIPE_IDENTITY_MODE: "sandbox", STRIPE_IDENTITY_RESULTS_KEY: "sk_test_x" })).toThrow(/restricted/));
  it("refuses a live key in sandbox", () => expect(() => stripeIdentityResults({ STRIPE_IDENTITY_MODE: "sandbox", STRIPE_IDENTITY_RESULTS_KEY: "rk_live_x" })).toThrow());
  it("accepts a test restricted key", () => expect(stripeIdentityResults({ STRIPE_IDENTITY_MODE: "sandbox", STRIPE_IDENTITY_RESULTS_KEY: "rk_test_x" })).not.toBeNull());
});
