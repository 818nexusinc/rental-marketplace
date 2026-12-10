import "server-only";
import { stripePaymentIntentId } from "@/modules/payments/reference";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadBooking, payVendor, stripeFor } from "@/modules/booking/handover";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { reverseTax } from "@/modules/payments/tax";
import { planReversals, type RefundSplitRow } from "./reversals";

export interface CaseRow {
  id: string; source: string; severity: string; title: string; related_type: string | null; related_id: string | null;
  recommended_action: string | null; evidence: Record<string, unknown>; status: string; created_at: string; order_number: string | null;
}

/** Open cases, most severe first. Staff-only callers. */
export async function listOpenCases(): Promise<CaseRow[]> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("exception_items").select("*").in("status", ["open", "in_progress"])
    .order("created_at", { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const rows = (data ?? []) as Omit<CaseRow, "order_number">[];
  const withOrders = await Promise.all(rows.map(async (c) => ({ ...c, order_number: await orderNumberFor(c.related_type, c.related_id) })));
  return withOrders.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
}

async function orderNumberFor(type: string | null, id: string | null): Promise<string | null> {
  if (!type || !id) return null;
  const db = createSupabaseAdminClient();
  if (type === "order") {
    const { data } = await db.from("orders").select("order_number").eq("id", id).maybeSingle();
    return (data?.order_number as string) ?? null;
  }
  if (type === "vendor_order") {
    const { data } = await db.from("vendor_orders").select("orders(order_number)").eq("id", id).maybeSingle();
    return ((data?.orders as unknown as { order_number: string } | null)?.order_number) ?? null;
  }
  if (type === "rental_booking") {
    const ctx = await loadBooking(id);
    return ctx?.orderNumber ?? null;
  }
  return null;
}

export interface StaffOrderView {
  id: string; order_number: string; status: string; total_charged_cents: number; is_sandbox: boolean; created_at: string;
  refunded_cents: number; vendor_paid: boolean; payment_intent: string | null;
  bookings: { id: string; status: string; starts_at: string; ends_at: string; title: string; vendor_order_id: string;
    deposit: { id: string; amount_cents: number; status: string; captured_cents: number } | null }[];
  sales: { id: string; status: string; title: string; quantity: number }[];
  history: { to_status: string; subject_type: string; note: string | null; created_at: string }[];
}

export async function getOrderForStaff(orderNumber: string): Promise<StaffOrderView | null> {
  if (!/^RM-[0-9A-F]{10}$/.test(orderNumber)) return null;
  const db = createSupabaseAdminClient();
  const { data: o } = await db.from("orders")
    .select(`id, order_number, status, total_charged_cents, is_sandbox, created_at,
      payments(id, stripe_payment_intent_id, status, refunds(amount_cents, status)),
      vendor_orders(id, vendor_settlements(id), deposits(id, amount_cents, status, captured_cents),
        order_items(quantity, price_snapshot, rental_bookings(id, status, starts_at, ends_at), sale_fulfilments(id, status)))`)
    .eq("order_number", orderNumber).maybeSingle();
  if (!o) return null;
  type R = { id: string; order_number: string; status: string; total_charged_cents: number; is_sandbox: boolean; created_at: string;
    payments: { stripe_payment_intent_id: string | null; status: string; refunds: { amount_cents: number; status: string }[] }[];
    vendor_orders: { id: string; vendor_settlements: { id: string }[]; deposits: { id: string; amount_cents: number; status: string; captured_cents: number }[];
      order_items: { quantity: number; price_snapshot: { title?: string }; rental_bookings: { id: string; status: string; starts_at: string; ends_at: string } | null;
        sale_fulfilments: { id: string; status: string } | null }[] }[] };
  const r = o as unknown as R;
  const paid = r.payments.find((p) => p.status === "succeeded");
  const { data: history } = await db.from("order_status_history").select("to_status, subject_type, note, created_at")
    .in("subject_id", [r.id, ...r.vendor_orders.flatMap((vo) => vo.order_items.flatMap((oi) => [oi.rental_bookings?.id, oi.sale_fulfilments?.id].filter((x): x is string => Boolean(x))))])
    .order("created_at");
  return {
    id: r.id, order_number: r.order_number, status: r.status, total_charged_cents: r.total_charged_cents, is_sandbox: r.is_sandbox, created_at: r.created_at,
    payment_intent: paid?.stripe_payment_intent_id ? stripePaymentIntentId(paid.stripe_payment_intent_id) : null,
    refunded_cents: (paid?.refunds ?? []).filter((x) => x.status === "succeeded").reduce((s, x) => s + x.amount_cents, 0),
    vendor_paid: r.vendor_orders.some((vo) => vo.vendor_settlements.length > 0),
    bookings: r.vendor_orders.flatMap((vo) => vo.order_items.flatMap((oi) => oi.rental_bookings ? [{
      ...oi.rental_bookings, title: oi.price_snapshot.title ?? "", vendor_order_id: vo.id, deposit: vo.deposits[0] ?? null,
    }] : [])),
    sales: r.vendor_orders.flatMap((vo) => vo.order_items.flatMap((oi) => oi.sale_fulfilments ? [{
      id: oi.sale_fulfilments.id, status: oi.sale_fulfilments.status, title: oi.price_snapshot.title ?? "", quantity: oi.quantity,
    }] : [])),
    history: (history ?? []) as StaffOrderView["history"],
  };
}

export type StaffResult = { ok: true; notice: string } | { ok: false; notice: string };

/**
 * Settles a disputed rental: captures part or all of the held deposit (with written findings),
 * or releases it, then pays the vendor what they're owed and closes the booking and its cases.
 */
export async function resolveDispute(staffId: string, bookingId: string, captureCents: number, findings: string): Promise<StaffResult> {
  const ctx = await loadBooking(bookingId);
  if (!ctx) return { ok: false, notice: "not_found" };
  if (ctx.status !== "disputed" && ctx.status !== "returned") return { ok: false, notice: "not_disputed" };
  const stripe = stripeFor(ctx);
  const db = createSupabaseAdminClient();
  const dep = ctx.deposit;

  if (captureCents > 0) {
    if (!dep || dep.status !== "authorized" || !dep.stripe_payment_intent_id) return { ok: false, notice: "no_hold" };
    if (captureCents > dep.amount_cents) return { ok: false, notice: "too_much" };
    if (!findings.trim()) return { ok: false, notice: "findings_required" };
    try {
      await stripe.paymentIntents.capture(dep.stripe_payment_intent_id, { amount_to_capture: captureCents }, { idempotencyKey: `deposit-capture-${dep.id}` });
    } catch (e) {
      console.error("deposit capture failed", e);
      return { ok: false, notice: "capture_failed" };
    }
    const { error } = await db.rpc("record_deposit_capture", {
      p_deposit_id: dep.id, p_amount_cents: captureCents, p_approver: staffId, p_findings: findings.slice(0, 2000), p_is_sandbox: ctx.isSandbox,
    });
    if (error) return { ok: false, notice: error.message.includes("not_authorized") ? "not_allowed" : "record_failed" };
  } else if (dep?.status === "authorized" && dep.stripe_payment_intent_id) {
    try {
      await stripe.paymentIntents.cancel(dep.stripe_payment_intent_id, {}, { idempotencyKey: `deposit-release-${dep.id}` });
      await db.rpc("record_deposit_result", { p_deposit_id: dep.id, p_payment_intent: null, p_status: "released" });
    } catch (e) {
      console.error("deposit release failed", e);
      return { ok: false, notice: "release_failed" };
    }
  }

  const fresh = await loadBooking(bookingId);
  const paid = await payVendor(fresh ?? ctx, stripe, staffId);
  if (paid.ok && paid.message === "returned_paid") {
    const { data: cases } = await db.from("exception_items").select("id").in("status", ["open", "in_progress"])
      .eq("related_type", "rental_booking").eq("related_id", bookingId);
    for (const c of cases ?? []) await db.rpc("resolve_exception", { p_id: c.id, p_staff: staffId, p_status: "resolved", p_note: findings.slice(0, 500) || "deposit released" });
    return { ok: true, notice: captureCents > 0 ? "captured_paid" : "released_paid" };
  }
  return { ok: true, notice: "payout_delayed" };
}

/**
 * Refund the customer. Before the store is paid, its share is taken off what it's owed.
 * After, its share of the refund (price minus commission) is reversed from its Stripe transfer.
 * A full refund also releases any deposit hold.
 */
export async function refundOrder(staffId: string, orderNumber: string, amountCents: number, reason: string): Promise<StaffResult> {
  const order = await getOrderForStaff(orderNumber);
  if (!order || !order.payment_intent) return { ok: false, notice: "no_payment" };
  if (amountCents < 1 || order.refunded_cents + amountCents > order.total_charged_cents) return { ok: false, notice: "too_much" };
  if (!reason.trim()) return { ok: false, notice: "reason_required" };
  const { stripe, sandbox } = stripeConnect();
  if (sandbox !== order.is_sandbox) return { ok: false, notice: "mode_mismatch" };
  let refundId: string;
  try {
    const refund = await stripe.refunds.create({ payment_intent: order.payment_intent, amount: amountCents, reason: "requested_by_customer",
      metadata: { order_number: orderNumber, approved_by: staffId } },
      { idempotencyKey: `refund-${order.id}-${order.refunded_cents}-${amountCents}` });
    refundId = refund.id;
  } catch (e) {
    console.error("refund failed", e);
    return { ok: false, notice: "refund_failed" };
  }
  const db = createSupabaseAdminClient();
  const { data: refundRowId, error } = await db.rpc("record_refund", {
    p_order_id: order.id, p_amount_cents: amountCents, p_reason: reason.slice(0, 500), p_stripe_refund_id: refundId, p_approver: staffId, p_is_sandbox: order.is_sandbox,
    p_after_payout: order.vendor_paid,
  });
  if (error) {
    // Stripe has refunded; make sure someone reconciles the record.
    await db.from("exception_items").insert({ source: "payments", severity: "critical", title: `Refund ${refundId} not recorded for ${orderNumber}`,
      related_type: "order", related_id: order.id, recommended_action: "Record the refund in the ledger", evidence: { error: error.message } });
    return { ok: false, notice: "record_failed" };
  }
  const reversalsOk = order.vendor_paid ? await reverseStoreShares(order, refundRowId as string, refundId, amountCents) : true;
  const full = order.refunded_cents + amountCents === order.total_charged_cents;
  try {
    await reverseTax(stripe, order.id, refundId, amountCents, full && order.refunded_cents === 0);
  } catch (e) {
    console.error("tax reversal failed", e);
    await db.from("exception_items").insert({ source: "payments", severity: "medium", title: `Tax reversal missing for refund ${refundId}`,
      related_type: "order", related_id: order.id, recommended_action: "Reverse the Stripe Tax transaction for this refund" });
  }
  if (full) {
    for (const b of order.bookings) {
      const ctx = await loadBooking(b.id);
      if (ctx?.deposit?.status === "authorized" && ctx.deposit.stripe_payment_intent_id) {
        try {
          await stripe.paymentIntents.cancel(ctx.deposit.stripe_payment_intent_id, {}, { idempotencyKey: `deposit-release-${ctx.deposit.id}` });
          await db.rpc("record_deposit_result", { p_deposit_id: ctx.deposit.id, p_payment_intent: null, p_status: "released" });
        } catch (e) {
          console.error("deposit release after refund failed", e);
        }
      }
    }
  }
  if (!order.vendor_paid) return { ok: true, notice: "refunded" };
  return { ok: true, notice: reversalsOk ? "refunded_reversed" : "refunded_reversal_missing" };
}

/**
 * Pulls each paid store's share of a refund back from its transfer. The refund itself is
 * already recorded, so anything that can't be reversed stays as an amount the store owes and
 * opens a critical case for staff. Returns false if any share is still owed.
 */
async function reverseStoreShares(order: { id: string; order_number: string; is_sandbox: boolean }, refundRowId: string, stripeRefundId: string, amountCents: number): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { stripe } = stripeConnect();
  // The split is computed for this refund's amount; reversible amounts already include
  // earlier reversals, so a retry never reverses twice.
  const { data, error } = await db.rpc("refund_split", { p_order_id: order.id, p_amount_cents: amountCents });
  if (error) {
    await openRecoveryCase(order, null, amountCents, `Couldn't work out the store's share of refund ${stripeRefundId}: ${error.message}`);
    return false;
  }
  let allOk = true;
  for (const r of planReversals((data ?? []) as RefundSplitRow[])) {
    if (r.amountCents > 0) {
      try {
        const reversal = await stripe.transfers.createReversal(r.transferId, {
          amount: r.amountCents, metadata: { order_number: order.order_number, refund: stripeRefundId },
        }, { idempotencyKey: `reversal-${stripeRefundId}-${r.vendorOrderId}` });
        const { error: recErr } = await db.rpc("record_transfer_reversal", {
          p_refund_id: refundRowId, p_vendor_order_id: r.vendorOrderId, p_stripe_reversal_id: reversal.id, p_amount_cents: r.amountCents, p_is_sandbox: order.is_sandbox,
        });
        if (recErr) {
          allOk = false;
          await openRecoveryCase(order, r.vendorOrderId, 0, `Reversal ${reversal.id} (${r.amountCents} cents) went through in Stripe but wasn't recorded: ${recErr.message}`);
        }
      } catch (e) {
        console.error("transfer reversal failed", e);
        allOk = false;
        await openRecoveryCase(order, r.vendorOrderId, r.amountCents, `Stripe refused to reverse ${r.amountCents} cents from transfer ${r.transferId}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (r.shortfallCents > 0) {
      allOk = false;
      await openRecoveryCase(order, r.vendorOrderId, r.shortfallCents, `The store's transfer is already fully reversed; ${r.shortfallCents} cents must be recovered another way.`);
    }
  }
  return allOk;
}

async function openRecoveryCase(order: { id: string; order_number: string }, vendorOrderId: string | null, cents: number, detail: string) {
  const db = createSupabaseAdminClient();
  await db.from("exception_items").insert({
    source: "payments", severity: "critical",
    title: cents > 0 ? `Recover ${(cents / 100).toFixed(2)} CAD from the store for ${order.order_number}` : `Reconcile store reversal for ${order.order_number}`,
    related_type: vendorOrderId ? "vendor_order" : "order", related_id: vendorOrderId ?? order.id,
    recommended_action: "Reverse the store's share in Stripe and record it, or agree repayment with the store",
    evidence: { detail },
  });
}

export async function closeCase(staffId: string, caseId: string, status: "resolved" | "dismissed", note: string) {
  const { error } = await createSupabaseAdminClient().rpc("resolve_exception", { p_id: caseId, p_staff: staffId, p_status: status, p_note: note.slice(0, 500) || null });
  return error ? { ok: false as const, notice: "record_failed" } : { ok: true as const, notice: "case_closed" };
}
