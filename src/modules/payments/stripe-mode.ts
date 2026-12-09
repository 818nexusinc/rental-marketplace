import { IntegrationUnavailableError, type IntegrationMode } from "@/modules/integrations/types";

/** Returns the key if it matches the mode: sk_test_/rk_test_ for sandbox, sk_live_/rk_live_ for production. */
export function checkStripeKey(mode: Exclude<IntegrationMode, "disabled">, key: string | undefined): string {
  if (!key) throw new IntegrationUnavailableError("stripe_connect", "STRIPE_SECRET_KEY is not set");
  const live = /^(sk|rk)_live_/.test(key);
  const test = /^(sk|rk)_test_/.test(key);
  if (mode === "sandbox" && !test) throw new IntegrationUnavailableError("stripe_connect", "sandbox mode needs a Stripe test key (sk_test_…)");
  if (mode === "production" && !live) throw new IntegrationUnavailableError("stripe_connect", "production mode needs a live Stripe key");
  return key;
}

export type PayoutStatus = "not_started" | "pending" | "active" | "restricted" | "rejected" | "unsupported";

/** The parts of a v2 Account we read. Kept structural so tests don't need the SDK. */
export interface AccountSnapshot {
  configuration?: { recipient?: { capabilities?: { stripe_balance?: { stripe_transfers?: { status?: string } | null } | null } | null } | null } | null;
  requirements?: { summary?: { minimum_deadline?: { status?: string } | null } | null } | null;
}

const KNOWN: PayoutStatus[] = ["pending", "active", "restricted", "rejected", "unsupported"];

/**
 * A vendor can be paid once the recipient configuration's stripe_transfers capability is active.
 * (charges_enabled / payouts_enabled are v1 ideas and don't apply to recipient accounts.)
 */
export function payoutStateFromAccount(account: AccountSnapshot): { status: PayoutStatus; detailsDue: boolean; payoutsEnabled: boolean } {
  const raw = account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status;
  const status: PayoutStatus = KNOWN.includes(raw as PayoutStatus) ? (raw as PayoutStatus) : "pending";
  const deadline = account.requirements?.summary?.minimum_deadline?.status;
  const detailsDue = deadline === "currently_due" || deadline === "past_due";
  return { status, detailsDue, payoutsEnabled: status === "active" };
}
