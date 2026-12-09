import "server-only";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { stripeIdentity } from "@/modules/payments/stripe-client";
import { evidenceFrom } from "./identity-evidence";

/** Starts a Stripe Identity check (photo ID + live selfie) and returns Stripe's hosted page. */
export async function startIdentityCheck(input: { profileId: string; email: string | null; returnUrl: string }): Promise<string> {
  const { stripe, sandbox } = stripeIdentity();
  const session = await stripe.identity.verificationSessions.create({
    type: "document",
    options: { document: { require_matching_selfie: true, require_live_capture: true, allowed_types: ["driving_license", "id_card", "passport"] } },
    provided_details: input.email ? { email: input.email } : undefined,
    client_reference_id: input.profileId,
    metadata: { profile_id: input.profileId },
    return_url: input.returnUrl,
  });
  await createSupabaseAdminClient().rpc("record_identity_check", {
    p_profile: input.profileId, p_session_ref: session.id, p_status: "processing", p_evidence: {}, p_is_sandbox: sandbox,
  });
  if (!session.url) throw new Error("Stripe returned no verification URL");
  return session.url;
}

/** Records a session's outcome. Safe to repeat (webhook and return page both call it). */
export async function applyIdentitySession(sessionId: string, stripeArg?: Stripe, sandboxArg?: boolean): Promise<string | null> {
  const { stripe, sandbox } = stripeArg ? { stripe: stripeArg, sandbox: sandboxArg ?? true } : stripeIdentity();
  const session = await stripe.identity.verificationSessions.retrieve(sessionId, { expand: ["verified_outputs", "verified_outputs.dob"] });
  const profileId = session.metadata?.profile_id ?? session.client_reference_id;
  if (!profileId) return null;
  const status = session.status === "verified" ? "verified"
    : session.status === "requires_input" ? "requires_input"
    : session.status === "canceled" ? "canceled" : "processing";
  const evidence = status === "verified" ? evidenceFrom(session.verified_outputs) : {};
  const { data, error } = await createSupabaseAdminClient().rpc("record_identity_check", {
    p_profile: profileId, p_session_ref: session.id, p_status: status, p_evidence: evidence, p_is_sandbox: sandbox,
  });
  if (error) throw new Error(`identity record failed: ${error.message}`);
  return data as string;
}

/** Verified kinds that count for checkout rules (test-mode checks count in test mode). */
export async function verifiedKindsForCheckout(profileId: string, includeSandbox: boolean): Promise<string[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("customer_verified_kinds", { p_profile: profileId, p_include_sandbox: includeSandbox });
  if (error) throw new Error(error.message);
  return (data as string[]) ?? [];
}
