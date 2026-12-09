import { IntegrationUnavailableError, type IdentityProvider, type InsuranceProvider, type IntegrationMode, type ShippingProvider } from "./types";
import { sandboxIdentityProvider } from "./sandbox";

/**
 * Activation dependencies mirror public.integration_configs. A provider moves to production only
 * when its dependency is met and the matching *_MODE env var is set (spec §108).
 */
export const ACTIVATION_DEPENDENCIES = {
  stripe_connect: "Stripe account with Connect enabled; test keys for sandbox, founder approval and live keys for production",
  stripe_identity: "Stripe Identity access for a Canada-based business (public beta) and production keys",
  freightcom: "Freightcom account, API key and written permission for the marketplace account model",
  google_maps: "Google Cloud project with Geocoding API enabled (billing account; free up to 10,000 requests a month) and GOOGLE_MAPS_SERVER_KEY",
  anthropic: "Claude API key (console.anthropic.com) with prepaid credits; ANTHROPIC_API_KEY and ANTHROPIC_MODE",
  insurance: "Signed agreement with a licensed Canadian insurer, broker or embedded provider; licensing confirmed",
} as const;

export function modeFromEnv(value: string | undefined): IntegrationMode {
  return value === "sandbox" || value === "production" ? value : "disabled";
}

export function getIdentityProvider(env: Record<string, string | undefined> = process.env): IdentityProvider {
  const mode = modeFromEnv(env.STRIPE_IDENTITY_MODE);
  if (mode === "sandbox") return sandboxIdentityProvider;
  // Production adapter is added together with the Stripe integration (MVP phase).
  throw new IntegrationUnavailableError("stripe_identity", ACTIVATION_DEPENDENCIES.stripe_identity);
}

export function getShippingProvider(): ShippingProvider {
  throw new IntegrationUnavailableError("freightcom", ACTIVATION_DEPENDENCIES.freightcom);
}

export function getInsuranceProvider(): InsuranceProvider {
  // Deliberately no default: insurance is never simulated as available (spec §23).
  throw new IntegrationUnavailableError("insurance", ACTIVATION_DEPENDENCIES.insurance);
}
