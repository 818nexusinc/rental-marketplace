import "server-only";
import { stripePaymentIntentId } from "@/modules/payments/reference";
import { notifyOrderCancelled } from "@/modules/notifications/events";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { reverseTax } from "@/modules/payments/tax";
import { authorize, transferVendorShare } from "./handover";

/**
 * Cancellation policy (founder decision 2026-12-09), computed in the database by
 * cancellation_quote: renter before the store's cutoff (24-72 h, default 48; 0064) = full refund, later = 50%, none once picked
 * up; vendor = always full; purchases before pick-up = full.
 */
export type CancelRule = "early_full" | "late_half" | "vendor_full" | "purchase_full" | "picked_up" | "not_cancellable" | "not_paid";
export interface CancelQuote { allowed: boolean; refundCents: number; rule: CancelRule }

export async function getCancellationQuote(orderId: string, by: "customer" | "vendor"): Promise<CancelQuote> {
  const { data, error } = await createSupabaseAdminClient().rpc("cancellation_quote", { p_order_id: orderId, p_by: by })
    .single<{ allowed: boolean; refund_cents: number; rule: CancelRule }>();
  if (error || !data) return { allowed: false, refundCents: 0, rule: "not_cancellable" };
  return { allowed: data.allowed, refundCents: data.refund_cents, rule: data.rule };
}

export type CancelResult = { ok: true; rule: CancelRule; refundCents: number } | { ok: false; error: "not_allowed" | "not_cancellable" | "refund_failed" | "record_failed" };

/** Refunds per the policy in Stripe, records it, cancels the order, then pays the vendor anything they keep. */
async function cancelOrder(orderId: string, by: "customer" | "vendor", actor: string, reason: string): Promise<CancelResult> {
  const db = createSupabaseAdminClient();
  const quote = await getCancellationQuote(orderId, by);
  if (!quote.allowed) return { ok: false, error: "not_cancellable" };
  const { data: o } = await db.from("orders")
    .select("id, order_number, is_sandbox, stripe_charge_id, payments(stripe_payment_intent_id, status), vendor_orders(id, organizations(stripe_account_id))")
    .eq("id", orderId).single();
  type R = { id: string; order_number: string; is_sandbox: boolean; stripe_charge_id: string | null;
    payments: { stripe_payment_intent_id: string | null; status: string }[];
    vendor_orders: { id: string; organizations: { stripe_account_id: string | null } | null }[] };
  const order = o as unknown as R;
  const ref = order.payments.find((p) => p.status === "succeeded")?.stripe_payment_intent_id;
  const pi = ref ? stripePaymentIntentId(ref) : undefined;
  const { stripe, sandbox } = stripeConnect();
  if (!pi || sandbox !== order.is_sandbox) return { ok: false, error: "not_cancellable" };

  let refundId: string | null = null;
  if (quote.refundCents > 0) {
    try {
      const refund = await stripe.refunds.create(
        { payment_intent: pi, amount: quote.refundCents, reason: "requested_by_customer", metadata: { order_number: order.order_number, cancelled_by: by, rule: quote.rule } },
        { idempotencyKey: `cancel-${orderId}` },
      );
      refundId = refund.id;
    } catch (e) {
      console.error("cancellation refund failed", e);
      return { ok: false, error: "refund_failed" };
    }
  }
  const { error } = await db.rpc("cancel_paid_order", {
    p_order_id: orderId, p_by: by, p_actor: actor, p_refund_cents: quote.refundCents, p_stripe_refund_id: refundId,
    p_reason: reason.slice(0, 500) || null, p_is_sandbox: order.is_sandbox,
  });
  if (error) {
    await db.from("exception_items").insert({ source: "payments", severity: "critical", title: `Cancellation refund ${refundId ?? "(none)"} not recorded for ${order.order_number}`,
      related_type: "order", related_id: orderId, recommended_action: "Record the refund and cancel the order", evidence: { error: error.message } });
    return { ok: false, error: "record_failed" };
  }
  if (refundId) {
    try {
      await reverseTax(stripe, orderId, refundId, quote.refundCents, quote.rule !== "late_half");
    } catch (e) {
      console.error("tax reversal failed", e);
      await db.from("exception_items").insert({ source: "payments", severity: "medium", title: `Tax reversal missing for refund ${refundId}`,
        related_type: "order", related_id: orderId, recommended_action: "Reverse the Stripe Tax transaction for this refund" });
    }
  }
  // Late cancellation: the vendor keeps their share of the non-refunded half, paid now.
  for (const vo of order.vendor_orders) {
    await transferVendorShare({ vendorOrderId: vo.id, orderNumber: order.order_number, stripeAccountId: vo.organizations?.stripe_account_id ?? null,
      chargeId: order.stripe_charge_id, isSandbox: order.is_sandbox }, stripe);
  }
  await notifyOrderCancelled(orderId, by, quote.refundCents, reason.slice(0, 500) || null);
  return { ok: true, rule: quote.rule, refundCents: quote.refundCents };
}

/** The renter cancels their own paid order. */
export async function cancelMyOrder(userId: string, orderId: string, reason: string): Promise<CancelResult> {
  const { data } = await createSupabaseAdminClient().from("orders").select("customer_profile_id").eq("id", orderId).maybeSingle();
  if (!data || data.customer_profile_id !== userId) return { ok: false, error: "not_allowed" };
  return cancelOrder(orderId, "customer", userId, reason);
}

/** The vendor cancels a booking: the renter always gets a full refund. */
export async function vendorCancelBooking(userId: string, bookingId: string, reason: string): Promise<CancelResult> {
  const ctx = await authorize(userId, bookingId);
  if (!ctx) return { ok: false, error: "not_allowed" };
  return cancelOrder(ctx.orderId, "vendor", userId, reason || "cancelled by the vendor");
}
