import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { PAGE_SIZE, type BrowseFilters } from "./filters";

export interface ListingCard {
  share_code: string;
  title: string;
  photo_paths: string[];
  category_slug: string;
  category_name_en: string;
  category_name_fr: string;
  vendor_name: string;
  vendor_city: string | null;
  vendor_badges: string[];
  daily_rate_cents: number | null;
  sale_price_cents: number | null;
  /** Rounded up to whole km; only set for "near" searches. */
  distance_km?: number;
}

const CARD_COLUMNS =
  "share_code, title, photo_paths, category_slug, category_name_en, category_name_fr, vendor_name, vendor_city, vendor_badges, daily_rate_cents, sale_price_cents";

/**
 * Published listings matching the filters: newest first, or nearest first when an origin is
 * given. Public data; cached for a few minutes.
 */
export async function searchListings(f: BrowseFilters, origin: { lat: number; lng: number } | null = null): Promise<{ items: ListingCard[]; total: number }> {
  "use cache";
  cacheTag("listings");
  cacheLife("minutes");
  const db = createSupabasePublicClient();
  let distances: Map<string, number> | null = null;
  if (origin) {
    const { data, error } = await db.rpc("listings_near", { p_lat: origin.lat, p_lng: origin.lng, p_radius_km: f.radius });
    if (error) throw new Error(`near search failed: ${error.message}`);
    distances = new Map(((data ?? []) as { share_code: string; distance_km: number }[]).map((r) => [r.share_code, r.distance_km]));
    if (distances.size === 0) return { items: [], total: 0 };
  }
  let query = db.from("public_listings").select(CARD_COLUMNS, { count: "exact" });
  if (distances) query = query.in("share_code", [...distances.keys()]);
  if (f.q) query = query.textSearch("search_tsv", f.q, { type: "websearch", config: "simple" });
  if (f.category) query = query.eq("category_slug", f.category);
  // Exact match, case-insensitive (no wildcards: city names are checked to letters, spaces and dashes).
  if (f.city) query = query.ilike("vendor_city", f.city.replace(/[%_\\]/g, ""));
  if (f.mode === "rent") query = query.not("daily_rate_cents", "is", null);
  if (f.mode === "buy") query = query.gt("sale_price_cents", 0);
  if (f.mode === "free") query = query.eq("sale_price_cents", 0);
  const from = (f.page - 1) * PAGE_SIZE;
  if (distances) {
    const d = distances;
    const { data, error } = await query.limit(500);
    if (error) throw new Error(`listing search failed: ${error.message}`);
    const all = ((data ?? []) as ListingCard[]).map((l) => ({ ...l, distance_km: d.get(l.share_code) }))
      .sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0));
    return { items: all.slice(from, from + PAGE_SIZE), total: all.length };
  }
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error(`listing search failed: ${error.message}`);
  return { items: (data ?? []) as ListingCard[], total: count ?? 0 };
}

/** Towns and cities that have at least one published listing, for the city filter. */
export async function listListingCities(): Promise<string[]> {
  "use cache";
  cacheTag("listings");
  cacheLife("minutes");
  const { data, error } = await createSupabasePublicClient().from("public_listings").select("vendor_city").limit(1000);
  if (error) throw new Error(`city list failed: ${error.message}`);
  const seen = new Map<string, string>();
  for (const r of data ?? []) {
    const city = (r.vendor_city as string | null)?.trim();
    if (city && !seen.has(city.toLowerCase())) seen.set(city.toLowerCase(), city);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr-CA"));
}
