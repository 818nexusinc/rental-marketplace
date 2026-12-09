import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { refundOrder } from "@/modules/admin/cases";

export interface StoreOrderRefund { order_number: string; refunded_cents: number; reversed_cents: number; last_refund_at: string }

/** For store members: refunds on these orders and what came back off the store's payout. */
export async function storeOrderRefunds(orgId: string, orderNumbers: string[]): Promise<Map<string, StoreOrderRefund>> {
  if (orderNumbers.length === 0) return new Map();
  const { data } = await (await createSupabaseServerClient()).rpc("store_order_refunds", { p_org: orgId, p_order_numbers: [...new Set(orderNumbers)] });
  return new Map(((data ?? []) as StoreOrderRefund[]).map((r) => [r.order_number, r]));
}

export interface StoreRefundable { order_number: string; charged_cents: number; refunded_cents: number; refundable_cents: number; store_paid: boolean }

/** Owner of the order's only store: what can still be refunded on each order. */
export async function storeRefundable(orgId: string, orderNumbers: string[]): Promise<Map<string, StoreRefundable>> {
  if (orderNumbers.length === 0) return new Map();
  const { data } = await (await createSupabaseServerClient()).rpc("store_refundable", { p_org: orgId, p_order_numbers: [...new Set(orderNumbers)] });
  return new Map(((data ?? []) as StoreRefundable[]).map((r) => [r.order_number, r]));
}

export type StoreRefundNotice = "store_refunded" | "store_refunded_reversed" | "store_refund_not_allowed" | "store_refund_too_much"
  | "store_refund_reason" | "store_refund_failed" | "store_refund_followup";

/**
 * The store's owner refunds its customer. The database decides who may (owner of the order's
 * only store); the money path is the same as a staff refund, including taking the store's share
 * back from a payout already sent.
 */
export async function startStoreRefund(userId: string, orgId: string, orderNumber: string, amountCents: number, reason: string): Promise<StoreRefundNotice> {
  if (!reason.trim()) return "store_refund_reason";
  const allowed = (await storeRefundable(orgId, [orderNumber])).get(orderNumber);
  if (!allowed) return "store_refund_not_allowed";
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > allowed.refundable_cents) return "store_refund_too_much";
  const r = await refundOrder(userId, orderNumber, amountCents, `Store refund: ${reason.trim()}`.slice(0, 500));
  if (r.ok) return r.notice === "refunded_reversed" ? "store_refunded_reversed" : r.notice === "refunded" ? "store_refunded" : "store_refund_followup";
  return r.notice === "too_much" ? "store_refund_too_much" : r.notice === "record_failed" ? "store_refund_followup" : "store_refund_failed";
}
