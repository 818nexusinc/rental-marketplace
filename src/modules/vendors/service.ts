import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { businessModels, ONBOARDING_ERRORS, type OnboardingInput } from "./onboarding-schema";

export interface MyOrganization {
  id: string;
  display_name: string;
  handle: string | null;
  kind: string;
  status: string;
  payouts_enabled: boolean;
  payout_status: string;
  payout_details_due: boolean;
  stripe_account_sandbox: boolean;
  role: string;
}

/** Organizations the signed-in user belongs to (RLS-scoped). */
export async function listMyOrganizations(userId: string): Promise<MyOrganization[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role, organizations(id, display_name, handle, kind, status, payouts_enabled, payout_status, payout_details_due, stripe_account_sandbox)")
    .eq("profile_id", userId);
  if (error) throw new Error(`could not load organizations: ${error.message}`);
  return (data ?? []).flatMap((row) => {
    const org = row.organizations as unknown as Omit<MyOrganization, "role"> | null;
    return org ? [{ ...org, role: row.role as string }] : [];
  });
}

export type CreateResult = { ok: true; organizationId: string } | { ok: false; field?: string; message: string };

export async function createVendorOrganization(v: OnboardingInput): Promise<CreateResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_vendor_organization", {
    p_kind: v.kind,
    p_display_name: v.displayName,
    p_legal_name: v.legalName || null,
    p_handle: v.handle,
    p_business_models: businessModels(v),
    p_line1: v.line1,
    p_line2: v.line2 || null,
    p_city: v.city,
    p_province: v.province,
    p_postal_code: v.postalCode,
    p_offers_local_delivery: v.offersDelivery,
    p_delivery_radius_km: v.offersDelivery ? v.deliveryRadiusKm ?? null : null,
  });
  if (error) {
    const known = ONBOARDING_ERRORS[error.message];
    if (known) return { ok: false, field: known.field, message: known.message };
    console.error("create_vendor_organization failed", error.code, error.message);
    return { ok: false, message: "Something went wrong saving your store. Please try again." };
  }
  return { ok: true, organizationId: data as string };
}

export interface ShareStatRow { channel: string; shares: number; visits: number; orders_confirmed: number }

/** Share and visit totals per platform for one store (storefront and listings combined). */
export async function getShareStats(organizationId: string): Promise<ShareStatRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendor_share_stats").select("channel, shares, visits, orders_confirmed").eq("organization_id", organizationId);
  if (error) throw new Error(`could not load share stats: ${error.message}`);
  const byChannel = new Map<string, ShareStatRow>();
  for (const r of data ?? []) {
    const cur = byChannel.get(r.channel) ?? { channel: r.channel, shares: 0, visits: 0, orders_confirmed: 0 };
    cur.shares += Number(r.shares); cur.visits += Number(r.visits); cur.orders_confirmed += Number(r.orders_confirmed);
    byChannel.set(r.channel, cur);
  }
  return [...byChannel.values()].sort((a, b) => b.visits - a.visits);
}

/**
 * The store a /sell page works on: the one named by ?store=, else the user's first.
 * Returns null when the user has no store yet (send them to onboarding).
 */
export async function getActiveStore(userId: string, storeId?: string | null): Promise<{ store: MyOrganization; stores: MyOrganization[] } | null> {
  const stores = await listMyOrganizations(userId);
  if (stores.length === 0) return null;
  return { store: stores.find((o) => o.id === storeId) ?? stores[0], stores };
}

/** Only the owner links the store's bank account and Stripe payout details. */
export function canManagePayouts(role: string): boolean {
  return role === "owner";
}

/** Roles that may create and edit listings (matches save_listing in the database). */
export function canManageListings(role: string): boolean {
  return role === "owner" || role === "manager";
}
