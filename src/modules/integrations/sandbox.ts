import type { IdentityProvider } from "./types";

/**
 * Sandbox identity provider for local development and automated tests. Results are labelled
 * mode "sandbox" and are stored with is_sandbox = true, so they never produce public badges.
 * Session refs ending in "_fail" simulate a failed check (spec §105 #2).
 */
export const sandboxIdentityProvider: IdentityProvider = {
  name: "sandbox_identity",
  async createVerificationSession({ profileId, returnUrl }) {
    const sessionRef = `sbx_vs_${profileId.slice(0, 8)}_${Date.now().toString(36)}`;
    return { provider: this.name, mode: "sandbox", data: { sessionRef, redirectUrl: `${returnUrl}?sandbox_session=${sessionRef}` } };
  },
  async getVerificationOutcome(sessionRef) {
    const failed = sessionRef.endsWith("_fail");
    return {
      provider: this.name,
      mode: "sandbox",
      data: failed ? { status: "requires_input" } : { status: "verified", ageOver18: true, documentCountry: "CA" },
    };
  },
};
