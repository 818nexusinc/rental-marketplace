import "server-only";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface ListingAddon { id: string; name: string; price_cents: number; per_day: boolean; max_quantity: number }
export interface ListingAgreement { id: string; organization_id: string; store_name: string; version: number; title: string; body: string; body_sha256: string }

export async function getListingAddons(shareCode: string): Promise<ListingAddon[]> {
  const { data } = await createSupabasePublicClient().rpc("listing_addons", { p_share_code: shareCode });
  return (data ?? []) as ListingAddon[];
}

export async function getListingAgreement(shareCode: string): Promise<ListingAgreement | null> {
  const { data } = await createSupabasePublicClient().rpc("listing_agreement", { p_share_code: shareCode }).maybeSingle();
  return (data as ListingAgreement | null) ?? null;
}

/** Reads "addon_<id>" quantities from a booking form. */
export function addonChoices(form: FormData): { id: string; qty: number }[] {
  const out: { id: string; qty: number }[] = [];
  for (const [k, v] of form) {
    const m = /^addon_([0-9a-f-]{36})$/.exec(k);
    const qty = Math.trunc(Number(v));
    if (m && qty > 0) out.push({ id: m[1], qty });
  }
  return out.slice(0, 10);
}
