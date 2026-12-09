import "server-only";
import { notifyGiveawayReleased, notifyOrderConfirmed, orderIdForFulfilment } from "@/modules/notifications/events";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { modeFromEnv } from "@/modules/integrations/registry";
import { isGiveaway } from "@/modules/sharing/format";
import { getPublicListing } from "@/modules/sharing/queries";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";
import { evaluateCustomerEligibility, type VerificationKind, type VerificationLevel } from "@/modules/trust/levels";
import { canHandleBookings } from "./handover";

export const CLAIM_ERRORS = [
  "listing_unavailable", "own_listing", "already_claimed", "too_many_claims", "insufficient_inventory", "verification_required", "failed",
] as const;
export type ClaimError = (typeof CLAIM_ERRORS)[number];

/** Most open giveaway claims one person can hold at a time (also enforced in the database). */
export const MAX_OPEN_CLAIMS = 3;

/**
 * Claims one unit of a free giveaway for pick-up. No payment: the claim is confirmed at once and
 * the unit is kept for the claimer until the giver hands it over or releases it.
 */
export async function claimGiveaway(input: {
  customerId: string; termsAccepted: boolean; shareCode: string;
}): Promise<{ ok: true; orderNumber: string } | { ok: false; error: ClaimError }> {
  const listing = await getPublicListing(input.shareCode);
  if (!listing || !isGiveaway(listing)) return { ok: false, error: "listing_unavailable" };
  const db = createSupabaseAdminClient();

  const { data: category } = await db.from("categories").select("min_customer_verification_level, is_high_risk")
    .eq("slug", listing.category_slug).single();
  const sandbox = modeFromEnv(process.env.STRIPE_IDENTITY_MODE) === "sandbox";
  const kinds = await verifiedKindsForCheckout(input.customerId, sandbox);
  const verdict = evaluateCustomerEligibility(
    { registered: true, termsAccepted: input.termsAccepted, verified: new Set(kinds as VerificationKind[]) },
    { offerType: "sale", valueCents: 0,
      categoryMinLevel: (category?.min_customer_verification_level ?? 1) as VerificationLevel, categoryHighRisk: Boolean(category?.is_high_risk) },
  );
  if (verdict.outcome !== "proceed") return { ok: false, error: "verification_required" };

  const { data, error } = await db.rpc("claim_giveaway", {
    p_customer: input.customerId, p_share_code: input.shareCode,
    p_snapshot: { kind: "giveaway", title: listing.title, shareCode: listing.share_code, vendorName: listing.vendor_name, unitPriceCents: 0, quantity: 1, subtotalCents: 0 },
  });
  if (error || !data?.[0]) {
    const known = CLAIM_ERRORS.find((c) => (error?.message ?? "").includes(c));
    if (!known) console.error("giveaway claim failed", error);
    return { ok: false, error: known ?? "failed" };
  }
  const claim = data[0] as { order_id: string; order_number: string };
  await notifyOrderConfirmed(claim.order_id);
  return { ok: true, orderNumber: claim.order_number };
}

/**
 * Gives a claimed item back to the pool: the giver after a no-show, or the claimer who changed
 * their mind. Anyone else is refused.
 */
export async function releaseGiveaway(userId: string, fulfilmentId: string, by: "giver" | "claimer"): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("sale_fulfilments")
    .select("id, status, order_items!inner(line_subtotal_cents, vendor_orders!inner(organization_id, orders!inner(customer_profile_id)))")
    .eq("id", fulfilmentId).maybeSingle();
  type R = { status: string; order_items: { line_subtotal_cents: number; vendor_orders: { organization_id: string; orders: { customer_profile_id: string } } } };
  const r = data as unknown as R | null;
  if (!r || r.status !== "confirmed" || r.order_items.line_subtotal_cents !== 0) return false;
  const vo = r.order_items.vendor_orders;
  if (by === "claimer" && vo.orders.customer_profile_id !== userId) return false;
  if (by === "giver") {
    const supabase = await createSupabaseServerClient();
    const { data: member } = await supabase.from("organization_members").select("role")
      .eq("organization_id", vo.organization_id).eq("profile_id", userId).maybeSingle();
    if (!member || !canHandleBookings(member.role as string)) return false;
  }
  const { error } = await db.rpc("release_giveaway_claim", {
    p_fulfilment_id: fulfilmentId, p_actor: userId, p_note: by === "giver" ? "giver released the claim (no-show)" : "claimer cancelled",
  });
  if (error) return false;
  const orderId = await orderIdForFulfilment(fulfilmentId);
  if (orderId) await notifyGiveawayReleased(orderId, by);
  return true;
}
