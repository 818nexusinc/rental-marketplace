import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { isHandle, isShareCode } from "./links";

export interface PublicListing {
  share_code: string;
  title: string;
  description: string;
  condition: string;
  photo_paths: string[];
  category_slug: string;
  category_name_en: string;
  category_name_fr: string;
  vendor_handle: string | null;
  vendor_name: string;
  vendor_kind: "individual" | "sole_proprietor" | "incorporated";
  vendor_badges: string[];
  daily_rate_cents: number | null;
  weekly_rate_cents: number | null;
  deposit_cents: number | null;
  sale_price_cents: number | null;
  vendor_city: string | null;
  vendor_province: string | null;
  min_rental_days: number | null;
  max_rental_days: number | null;
  cleaning_fee_cents: number | null;
  booking_mode: "instant" | "request" | null;
}

export interface PublicStorefront {
  handle: string;
  display_name: string;
  kind: PublicListing["vendor_kind"];
  bio: string | null;
  logo_path: string | null;
  service_area_text: string | null;
  social_profiles: Record<string, string>;
  badges: string[];
  listing_count: number;
}

/** Published listing by share code, or null. Cached; vendors' edits revalidate the tag. */
export async function getPublicListing(code: string): Promise<PublicListing | null> {
  "use cache";
  cacheTag(`listing:${code}`);
  cacheLife("minutes");
  if (!isShareCode(code)) return null;
  const { data, error } = await createSupabasePublicClient()
    .from("public_listings").select("*").eq("share_code", code).maybeSingle();
  if (error) throw new Error(`public listing lookup failed: ${error.message}`);
  return (data as PublicListing | null) ?? null;
}

export async function getPublicStorefront(handle: string): Promise<{ store: PublicStorefront; listings: PublicListing[] } | null> {
  "use cache";
  cacheTag(`storefront:${handle}`);
  cacheLife("minutes");
  if (!isHandle(handle)) return null;
  const supabase = createSupabasePublicClient();
  const { data: store, error } = await supabase.from("public_storefronts").select("*").eq("handle", handle).maybeSingle();
  if (error) throw new Error(`storefront lookup failed: ${error.message}`);
  if (!store) return null;
  const { data: listings, error: listErr } = await supabase
    .from("public_listings").select("*").eq("vendor_handle", handle).order("title").limit(60);
  if (listErr) throw new Error(`storefront listings failed: ${listErr.message}`);
  return { store: store as PublicStorefront, listings: (listings ?? []) as PublicListing[] };
}

export interface StorePolicies { return_days: number; return_note: string | null; pickup_city: string | null; offers_delivery: boolean; delivery_cities: string[]; delivery_radius_km: number | null }

/** Returns, pick-up and delivery terms shown on the storefront. */
export async function getStorePolicies(handle: string): Promise<StorePolicies | null> {
  "use cache";
  cacheTag(`storefront:${handle}`);
  cacheLife("minutes");
  if (!isHandle(handle)) return null;
  const { data } = await createSupabasePublicClient().rpc("store_policies", { p_handle: handle });
  return ((data ?? []) as StorePolicies[])[0] ?? null;
}
