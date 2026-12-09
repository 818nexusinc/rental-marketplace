import "server-only";
import Stripe from "stripe";
import { ACTIVATION_DEPENDENCIES, modeFromEnv } from "@/modules/integrations/registry";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { checkStripeKey } from "./stripe-mode";

let cached: { key: string; client: Stripe } | undefined;

function clientFor(key: string): Stripe {
  if (cached?.key !== key) cached = { key, client: new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "rental-marketplace" } }) };
  return cached.client;
}

/** Stripe Identity uses the same platform account, switched on separately (STRIPE_IDENTITY_MODE). */
export function stripeIdentity(env: Record<string, string | undefined> = process.env): { stripe: Stripe; sandbox: boolean } {
  const mode = modeFromEnv(env.STRIPE_IDENTITY_MODE);
  if (mode === "disabled") throw new IntegrationUnavailableError("stripe_identity", ACTIVATION_DEPENDENCIES.stripe_identity);
  return { stripe: clientFor(checkStripeKey(mode, env.STRIPE_SECRET_KEY)), sandbox: mode === "sandbox" };
}

/**
 * The platform's Stripe client, or IntegrationUnavailableError when Connect is switched off.
 * Sandbox mode only accepts test keys and production only live keys, so a live key can never
 * be used by accident while the founder is testing (AGENTS.md hard limits).
 */
export function stripeConnect(env: Record<string, string | undefined> = process.env): { stripe: Stripe; sandbox: boolean } {
  const mode = modeFromEnv(env.STRIPE_CONNECT_MODE);
  if (mode === "disabled") throw new IntegrationUnavailableError("stripe_connect", ACTIVATION_DEPENDENCIES.stripe_connect);
  return { stripe: clientFor(checkStripeKey(mode, env.STRIPE_SECRET_KEY)), sandbox: mode === "sandbox" };
}
