import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type RateError = "not_allowed" | "already_rated" | "not_completed" | "too_late" | "invalid_rating" | "too_long" | "failed";

/** The store's team rates the customer of a completed order (the database checks everything). */
export async function rateCustomer(orgId: string, orderNumber: string, rating: number, note: string): Promise<RateError | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("rate_customer", { p_org: orgId, p_order_number: orderNumber, p_rating: rating, p_note: note });
  if (!error) return null;
  const known: RateError[] = ["not_allowed", "already_rated", "not_completed", "too_late", "invalid_rating", "too_long"];
  const code = known.find((k) => error.message.includes(k));
  if (!code) console.error("rate_customer failed", error.message);
  return code ?? "failed";
}

/** This store's ratings, by order number (RLS: store members only). */
export async function storeRatingsByOrder(orgId: string): Promise<Map<string, number>> {
  const { data } = await (await createSupabaseServerClient()).from("customer_ratings")
    .select("rating, vendor_orders!inner(orders!inner(order_number))").eq("organization_id", orgId);
  type R = { rating: number; vendor_orders: { orders: { order_number: string } } };
  return new Map(((data ?? []) as unknown as R[]).map((r) => [r.vendor_orders.orders.order_number, r.rating]));
}
