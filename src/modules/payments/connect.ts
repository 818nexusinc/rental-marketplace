import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { stripeConnect } from "./stripe-client";
import { payoutStateFromAccount, type AccountSnapshot } from "./stripe-mode";

const INCLUDE = ["configuration.recipient", "requirements"] as const;

interface StoreForPayouts {
  id: string;
  display_name: string;
  stripe_account_id: string | null;
  stripe_account_sandbox: boolean;
}

async function loadStore(organizationId: string): Promise<StoreForPayouts> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("organizations")
    .select("id, display_name, stripe_account_id, stripe_account_sandbox").eq("id", organizationId).single();
  if (error || !data) throw new Error(`store not found: ${error?.message ?? organizationId}`);
  return data as StoreForPayouts;
}

async function saveState(organizationId: string, accountId: string, sandbox: boolean, account: AccountSnapshot) {
  const state = payoutStateFromAccount(account);
  const db = createSupabaseAdminClient();
  const { error } = await db.from("organizations").update({
    stripe_account_id: accountId,
    stripe_account_sandbox: sandbox,
    payout_status: state.status,
    payout_details_due: state.detailsDue,
    payouts_enabled: state.payoutsEnabled,
    payout_status_checked_at: new Date().toISOString(),
  }).eq("id", organizationId);
  if (error) throw new Error(`could not save payout status: ${error.message}`);
  return state;
}

/**
 * The store's Stripe connected account, created on first use. The account receives transfers
 * only (recipient configuration): the platform takes the payment, holds it, and pays the vendor
 * after the rental, so Stripe fees and losses sit with the platform. Stripe only allows
 * "application" collectors for recipient-only accounts; the Connect platform profile must declare
 * platform loss liability.
 */
async function ensureAccount(store: StoreForPayouts, contactEmail: string, locale: "en-CA" | "fr-CA") {
  const { stripe, sandbox } = stripeConnect();
  // A test account never carries over to live mode.
  if (store.stripe_account_id && store.stripe_account_sandbox === sandbox) return { accountId: store.stripe_account_id, stripe, sandbox };
  const account = await stripe.v2.core.accounts.create({
    contact_email: contactEmail,
    display_name: store.display_name,
    dashboard: "express",
    identity: { country: "ca" },
    configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
    defaults: {
      currency: "cad",
      locales: [locale],
      responsibilities: { fees_collector: "application", losses_collector: "application" },
    },
    metadata: { organization_id: store.id },
    include: [...INCLUDE],
  }, { idempotencyKey: `connect-account-${sandbox ? "test" : "live"}-${store.id}` });
  await saveState(store.id, account.id, sandbox, account as AccountSnapshot);
  return { accountId: account.id, stripe, sandbox };
}

/** A fresh, single-use Stripe onboarding link for the store. */
export async function payoutOnboardingLink(input: {
  organizationId: string; contactEmail: string; locale: "en-CA" | "fr-CA"; refreshUrl: string; returnUrl: string;
}): Promise<string> {
  const store = await loadStore(input.organizationId);
  const { accountId, stripe } = await ensureAccount(store, input.contactEmail, input.locale);
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        refresh_url: input.refreshUrl,
        return_url: input.returnUrl,
        collection_options: { fields: "eventually_due" },
      },
    },
  });
  return link.url;
}

/** Re-reads the account from Stripe and records whether the store can be paid. */
export async function syncPayoutStatus(organizationId: string) {
  const store = await loadStore(organizationId);
  if (!store.stripe_account_id) return null;
  const { stripe, sandbox } = stripeConnect();
  if (store.stripe_account_sandbox !== sandbox) return null;
  const account = await stripe.v2.core.accounts.retrieve(store.stripe_account_id, { include: [...INCLUDE] });
  return saveState(store.id, account.id, sandbox, account as AccountSnapshot);
}

/** Same as syncPayoutStatus, looked up by Stripe account (for webhooks). */
export async function syncPayoutStatusByAccount(accountId: string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("organizations").select("id").eq("stripe_account_id", accountId).maybeSingle();
  return data ? syncPayoutStatus(data.id as string) : null;
}
