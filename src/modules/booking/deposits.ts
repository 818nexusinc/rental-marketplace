import "server-only";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { holdExpiry } from "./deposit-expiry";
import { loadBooking } from "./handover";

export async function placeDepositHold(stripe: Stripe, o: {
  amountCents: number; customer: string; paymentMethod: string; orderId: string; orderNumber: string; depositId: string; idempotencyKey: string;
}): Promise<{ id: string; expiresAt: Date }> {
  const pi = await stripe.paymentIntents.create({
    amount: o.amountCents, currency: "cad", customer: o.customer, payment_method: o.paymentMethod,
    capture_method: "manual", off_session: true, confirm: true,
    description: `Refundable deposit for order ${o.orderNumber}`,
    metadata: { order_id: o.orderId, deposit_id: o.depositId }, transfer_group: o.orderNumber,
    expand: ["latest_charge"],
  }, { idempotencyKey: o.idempotencyKey });
  if (pi.status !== "requires_capture") throw new Error(`deposit status ${pi.status}`);
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  return { id: pi.id, expiresAt: holdExpiry(charge?.payment_method_details?.card?.capture_before) };
}

export interface RenewalSummary { due: number; renewed: number; declined: number; skipped: number }

/**
 * Renews deposit holds that lapse within 36 hours while the item is out or under review:
 * a new hold first, then the old one is released, so the deposit is never uncovered.
 * A declined renewal opens a staff case; it's retried at most once a day.
 */
export async function renewDepositHolds(): Promise<RenewalSummary> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("deposits_to_reauthorize", { p_within_hours: 36 });
  if (error) throw new Error(`deposits_to_reauthorize: ${error.message}`);
  const rows = (data ?? []) as { deposit_id: string; booking_id: string; payment_intent: string }[];
  const out: RenewalSummary = { due: rows.length, renewed: 0, declined: 0, skipped: 0 };
  if (rows.length === 0) return out;

  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch (e) {
    if (e instanceof IntegrationUnavailableError) return { ...out, skipped: rows.length };
    throw e;
  }

  for (const r of rows) {
    const ctx = await loadBooking(r.booking_id);
    const dep = ctx?.deposit;
    if (!ctx || !dep || dep.id !== r.deposit_id || ctx.isSandbox !== sandbox || !ctx.customerRef || !ctx.paymentMethod) {
      out.skipped++;
      continue;
    }
    let fresh: { id: string; expiresAt: Date };
    try {
      fresh = await placeDepositHold(stripe, {
        amountCents: dep.amount_cents, customer: ctx.customerRef, paymentMethod: ctx.paymentMethod, orderId: ctx.orderId,
        orderNumber: ctx.orderNumber, depositId: dep.id, idempotencyKey: `deposit-renew-${dep.id}-${r.payment_intent}`,
      });
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      await db.rpc("mark_deposit_reauthorization_needed", { p_deposit_id: dep.id, p_reason: reason });
      out.declined++;
      continue;
    }
    const { data: swapped } = await db.rpc("record_deposit_reauthorization", {
      p_deposit_id: dep.id, p_old_payment_intent: r.payment_intent, p_new_payment_intent: fresh.id, p_expires_at: fresh.expiresAt.toISOString(),
    });
    // Release whichever hold is no longer on record: the old one after a swap, the new one if the
    // deposit changed meanwhile (released or captured by staff).
    const release = swapped ? r.payment_intent : fresh.id;
    try {
      await stripe.paymentIntents.cancel(release, {}, { idempotencyKey: `deposit-renew-release-${release}` });
    } catch (e) {
      console.error("could not release replaced deposit hold", release, e);
    }
    if (swapped) out.renewed++; else out.skipped++;
  }
  return out;
}
