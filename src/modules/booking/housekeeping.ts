import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { syncCheckoutSession } from "./checkout";

/** Days a giveaway claim may wait for pick-up before the item goes back up. */
export const GIVEAWAY_CLAIM_DAYS = 14;

export interface UnpaidSweep { checked: number; cancelled: number; confirmed: number; skipped: number }

/**
 * Unpaid orders whose checkout is long over. Stripe has the last word on each one that had a
 * session (a late payment is confirmed, an expired session cancels); orders that never reached
 * Stripe are cancelled directly. Without Stripe keys the session ones are left alone.
 */
export async function sweepUnpaidOrders(): Promise<UnpaidSweep> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("stale_unpaid_orders", { p_min_age_minutes: 60, p_limit: 50 });
  if (error) throw new Error(`stale_unpaid_orders: ${error.message}`);
  const rows = (data ?? []) as { order_id: string; checkout_session_id: string | null }[];
  let stripeOn = true;
  try { stripeConnect(); } catch (e) { if (e instanceof IntegrationUnavailableError) stripeOn = false; else throw e; }

  const out: UnpaidSweep = { checked: rows.length, cancelled: 0, confirmed: 0, skipped: 0 };
  for (const r of rows) {
    try {
      if (r.checkout_session_id) {
        if (!stripeOn) { out.skipped++; continue; }
        const result = await syncCheckoutSession(r.checkout_session_id);
        if (result === "cancelled") out.cancelled++;
        else if (result === "confirmed" || result === "already_confirmed") out.confirmed++;
        else out.skipped++;
      } else {
        const { data: done } = await db.rpc("cancel_unpaid_order", { p_order_id: r.order_id, p_reason: "checkout never started" });
        if (done) out.cancelled++; else out.skipped++;
      }
    } catch (e) {
      console.error("unpaid order sweep failed for", r.order_id, e);
      out.skipped++;
    }
  }
  return out;
}

/** Giveaway claims not picked up in time; returns the released order ids. */
export async function expireGiveawayClaims(days = GIVEAWAY_CLAIM_DAYS): Promise<string[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("expire_giveaway_claims", { p_days: days });
  if (error) throw new Error(`expire_giveaway_claims: ${error.message}`);
  return ((data ?? []) as { order_id: string }[]).map((r) => r.order_id);
}

/** Holds that lapsed before becoming an order line. */
export async function releaseLapsedHolds(): Promise<number> {
  const { data, error } = await createSupabaseAdminClient().rpc("release_expired_holds");
  if (error) throw new Error(`release_expired_holds: ${error.message}`);
  return Number(data ?? 0);
}

export interface ReminderDue { order_id: string; booking_id: string; kind: "pickup" | "return"; due_on: string }

/** Rental pick-ups and returns due today or tomorrow, Atlantic time. */
export async function rentalRemindersDue(): Promise<ReminderDue[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("rental_reminders_due", { p_timezone: "America/Moncton" });
  if (error) throw new Error(`rental_reminders_due: ${error.message}`);
  return (data ?? []) as ReminderDue[];
}
