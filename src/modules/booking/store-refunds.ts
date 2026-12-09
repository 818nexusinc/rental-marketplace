import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface StoreOrderRefund { order_number: string; refunded_cents: number; reversed_cents: number; last_refund_at: string }

/** For store members: refunds on these orders and what came back off the store's payout. */
export async function storeOrderRefunds(orgId: string, orderNumbers: string[]): Promise<Map<string, StoreOrderRefund>> {
  if (orderNumbers.length === 0) return new Map();
  const { data } = await (await createSupabaseServerClient()).rpc("store_order_refunds", { p_org: orgId, p_order_numbers: [...new Set(orderNumbers)] });
  return new Map(((data ?? []) as StoreOrderRefund[]).map((r) => [r.order_number, r]));
}
