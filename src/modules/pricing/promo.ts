import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const normalizePromo = (code: string | null | undefined) => {
  const c = (code ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{3,20}$/.test(c) ? c : null;
};

/** Discount (cents) this code gives this customer on this listing's store, from the database rule. */
export async function promoDiscount(shareCode: string, code: string | null, subtotalCents: number, customerId: string, kind: "rent" | "sale"):
  Promise<{ organizationId: string; cents: number } | null> {
  if (!code) return null;
  const { data } = await createSupabaseAdminClient().rpc("promo_quote", { p_share_code: shareCode, p_code: code, p_subtotal: subtotalCents, p_customer: customerId, p_kind: kind }).maybeSingle();
  const r = data as { organization_id: string; discount_cents: number } | null;
  return r ? { organizationId: r.organization_id, cents: r.discount_cents } : null;
}

export async function redeemPromo(orderId: string, organizationId: string, code: string, customerId: string, cents: number): Promise<boolean> {
  const { error } = await createSupabaseAdminClient().rpc("redeem_promo", { p_order: orderId, p_org: organizationId, p_code: code, p_customer: customerId, p_discount: cents });
  if (error) console.error("promo redemption failed", error.message);
  return !error;
}
