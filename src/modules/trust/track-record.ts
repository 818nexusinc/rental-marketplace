import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CustomerPassport, StoreReliability } from "./track-record-format";

/** Public: a store's completed orders and since when it's on the platform. Cached for an hour. */
export async function getStoreTrackRecord(by: { handle?: string; shareCode?: string }): Promise<{ completed: number; since: string } | null> {
  "use cache";
  cacheTag(by.handle ? `track:${by.handle}` : `track:code:${by.shareCode}`);
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().rpc("store_track_record", { p_handle: by.handle ?? null, p_share_code: by.shareCode ?? null });
  const r = ((data ?? []) as { completed_orders: number; on_platform_since: string }[])[0];
  return r ? { completed: r.completed_orders, since: r.on_platform_since } : null;
}

/** For store members: the customers behind these orders (the database checks membership). */
export async function customerPassports(orgId: string, orderNumbers: string[]): Promise<Map<string, CustomerPassport>> {
  if (orderNumbers.length === 0) return new Map();
  const { data } = await (await createSupabaseServerClient()).rpc("customer_passports", { p_org: orgId, p_order_numbers: [...new Set(orderNumbers)] });
  return new Map(((data ?? []) as CustomerPassport[]).map((p) => [p.order_number, p]));
}

/** The signed-in customer's own summary, exactly as stores see it (null when signed out). */
export async function myPassport(): Promise<CustomerPassport | null> {
  const { data } = await (await createSupabaseServerClient()).rpc("my_passport");
  const r = ((data ?? []) as Omit<CustomerPassport, "order_number">[])[0];
  return r ? { ...r, order_number: "" } : null;
}

export interface MyRating {
  id: string; store_name: string; rating: number; note: string; rated_at: string; order_number: string;
  disputed_at: string | null; hidden: boolean; hidden_reason: string | null;
}

/** Stores' ratings of the signed-in customer, newest first, with their notes. */
export async function myCustomerRatings(): Promise<MyRating[]> {
  const { data } = await (await createSupabaseServerClient()).rpc("my_customer_ratings");
  return (data ?? []) as MyRating[];
}

/** Public: how fast a store answers requests and how often it cancels (last 12 months). Cached for an hour. */
export async function getStoreReliability(by: { handle?: string; shareCode?: string }): Promise<StoreReliability | null> {
  "use cache";
  cacheTag(by.handle ? `track:${by.handle}` : `track:code:${by.shareCode}`);
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().rpc("store_reliability", { p_handle: by.handle ?? null, p_share_code: by.shareCode ?? null });
  return ((data ?? []) as StoreReliability[])[0] ?? null;
}
