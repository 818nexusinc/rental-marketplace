import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface ListingDetail { share_code: string; brand: string | null; model: string | null; attributes: Record<string, string>; monthly_rate_cents: number | null; lat: number | null; lng: number | null }

/** Brand, model, filter values, monthly rate and an approximate (~1 km) map point per listing. */
export async function listingDetails(codes: string[]): Promise<ListingDetail[]> {
  "use cache";
  cacheTag("listings");
  cacheLife("minutes");
  if (!codes.length) return [];
  const { data, error } = await createSupabasePublicClient().rpc("listing_details", { p_codes: codes.slice(0, 60) });
  if (error) throw new Error(`listing details failed: ${error.message}`);
  return (data ?? []) as ListingDetail[];
}
