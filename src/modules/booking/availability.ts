import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface DayAvailability { day: string; available: number }

/** Free units per day for a published rental listing. A guide only: booking re-checks under a lock. */
export async function getAvailability(shareCode: string, from: string, days: number): Promise<DayAvailability[]> {
  "use cache";
  cacheTag(`availability:${shareCode}`);
  cacheLife("seconds");
  const { data, error } = await createSupabasePublicClient()
    .rpc("listing_availability", { p_share_code: shareCode, p_from: from, p_days: days });
  if (error) throw new Error(`availability lookup failed: ${error.message}`);
  return (data ?? []) as DayAvailability[];
}

/** Units free on every day from start up to (not including) the return day. */
export function availableForRange(days: DayAvailability[], start: string, end: string): number | null {
  const inRange = days.filter((d) => d.day >= start && d.day < end);
  if (inRange.length === 0) return null;
  return Math.min(...inRange.map((d) => d.available));
}

/**
 * Units a customer can buy right now (0 when sold out), or null if the count can't be read
 * (for example before the 0018 database update). A guide only: checkout re-checks under a lock.
 */
export async function getSaleStock(shareCode: string): Promise<number | null> {
  "use cache";
  cacheTag(`availability:${shareCode}`);
  cacheLife("seconds");
  const { data, error } = await createSupabasePublicClient().rpc("listing_sale_stock", { p_share_code: shareCode });
  if (error) {
    console.error("stock lookup failed", error.message);
    return null;
  }
  return typeof data === "number" ? data : 0;
}

/** The store's returns policy for a listing (public). Cached briefly; stores rarely change it. */
export async function getReturnPolicy(shareCode: string): Promise<{ days: number; note: string | null } | null> {
  "use cache";
  cacheTag(`availability:${shareCode}`);
  cacheLife("minutes");
  const { data, error } = await createSupabasePublicClient().rpc("listing_return_policy", { p_share_code: shareCode });
  if (error) return null;
  const row = ((data ?? []) as { return_days: number; return_note: string | null }[])[0];
  return row ? { days: row.return_days, note: row.return_note } : null;
}
