import { describe, expect, it } from "vitest";
import { getIdentityProvider, getInsuranceProvider, getShippingProvider } from "./registry";
import { IntegrationUnavailableError } from "./types";

describe("integration registry", () => {
  it("refuses disabled providers with their activation dependency", () => {
    expect(() => getIdentityProvider({})).toThrow(IntegrationUnavailableError);
    expect(() => getInsuranceProvider()).toThrow(/licensed Canadian insurer/);
    expect(() => getShippingProvider()).toThrow(/Freightcom/);
  });

  it("labels sandbox results as sandbox", async () => {
    const idp = getIdentityProvider({ STRIPE_IDENTITY_MODE: "sandbox" });
    const s = await idp.createVerificationSession({ profileId: "abcdef1234", returnUrl: "http://localhost/verify", requireSelfie: true });
    expect(s.mode).toBe("sandbox");
    const outcome = await idp.getVerificationOutcome(`${s.data.sessionRef}_fail`);
    expect(outcome.data.status).toBe("requires_input");
  });
});
