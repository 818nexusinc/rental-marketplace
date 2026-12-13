import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type QuickStartError = "postal_code_invalid" | "city_required" | "region_not_open" | "too_many_stores" | "failed";

/** The person's store, or a new personal one from just a postal code and town (migration 0063). */
export async function quickStartStore(postalCode: string, city: string): Promise<{ ok: true; organizationId: string } | { ok: false; error: QuickStartError }> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("quick_start_store", { p_postal_code: postalCode, p_city: city });
  if (error) {
    const known = (["postal_code_invalid", "city_required", "region_not_open", "too_many_stores"] as const).find((k) => error.message.includes(k));
    if (!known) console.error("quick_start_store failed", error.message);
    return { ok: false, error: known ?? "failed" };
  }
  return { ok: true, organizationId: data as string };
}

/** Personal stores start without a street address; this says whether it's still missing. */
export async function storeNeedsStreet(organizationId: string): Promise<boolean> {
  const { data } = await (await createSupabaseServerClient()).rpc("store_needs_street", { p_org: organizationId });
  return data === true;
}
