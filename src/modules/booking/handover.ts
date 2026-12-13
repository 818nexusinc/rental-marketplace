import { lateFee } from "./late-fee";
import "server-only";
import { placeDepositHold } from "./deposits";
import { notifyRequestAnswered } from "@/modules/notifications/events";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { stripeConnect } from "@/modules/payments/stripe-client";

/** Roles that hand items over and check them back in. */
export function canHandleBookings(role: string): boolean {
  return role === "owner" || role === "manager" || role === "staff";
}

export interface VendorBooking {
  booking_id: string;
  booking_status: string;
  starts_at: string;
  ends_at: string;
  order_number: string;
  title: string;
  subtotal_cents: number;
  commission_cents: number;
  deposit: { amount_cents: number; status: string } | null;
  /** Set when the renter chose delivery (the store drops off and collects). */
  delivery: { orderId: string; feeCents: number } | null;
}

type Row = {
  id: string; commission_cents: number; fulfilment_method: string; delivery_fee_cents: number;
  orders: { id: string; order_number: string; status: string } | null;
  deposits: { amount_cents: number; status: string }[];
  order_items: { line_subtotal_cents: number; price_snapshot: { title?: string }; rental_bookings: { id: string; status: string; starts_at: string; ends_at: string } | null }[];
};

/** Paid rental bookings for a store, soonest first (RLS: members only). */
export async function listVendorBookings(organizationId: string): Promise<VendorBooking[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("vendor_orders")
    .select("id, commission_cents, fulfilment_method, delivery_fee_cents, orders(id, order_number, status), deposits(amount_cents, status), order_items(line_subtotal_cents, price_snapshot, rental_bookings(id, status, starts_at, ends_at))")
    .eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(`could not load bookings: ${error.message}`);
  const rows = (data ?? []) as unknown as Row[];
  return rows
    .filter((r) => r.orders && r.orders.status !== "pending_payment" && r.orders.status !== "cancelled")
    .flatMap((r) => r.order_items.flatMap((oi) => oi.rental_bookings ? [{
      booking_id: oi.rental_bookings.id,
      booking_status: oi.rental_bookings.status,
      starts_at: oi.rental_bookings.starts_at,
      ends_at: oi.rental_bookings.ends_at,
      order_number: r.orders!.order_number,
      title: oi.price_snapshot.title ?? "",
      subtotal_cents: oi.line_subtotal_cents,
      commission_cents: r.commission_cents,
      deposit: r.deposits[0] ? { amount_cents: r.deposits[0].amount_cents, status: r.deposits[0].status } : null,
      delivery: r.fulfilment_method === "local_delivery" ? { orderId: r.orders!.id, feeCents: r.delivery_fee_cents } : null,
    }] : []))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export interface BookingContext {
  bookingId: string; status: string; vendorOrderId: string; organizationId: string; orderId: string; orderNumber: string;
  customerRef: string | null; paymentMethod: string | null; chargeId: string | null; isSandbox: boolean;
  stripeAccountId: string | null; netCents: number;
  deposit: { id: string; amount_cents: number; status: string; stripe_payment_intent_id: string | null } | null;
}

export async function loadBooking(bookingId: string): Promise<BookingContext | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("rental_bookings")
    .select(`id, status, order_items!inner(line_subtotal_cents, vendor_orders!inner(id, organization_id, commission_cents,
      organizations!inner(stripe_account_id),
      orders!inner(id, order_number, stripe_customer_id, stripe_payment_method_id, stripe_charge_id, is_sandbox),
      deposits(id, amount_cents, status, stripe_payment_intent_id)))`)
    .eq("id", bookingId).maybeSingle();
  if (!data) return null;
  type R = { id: string; status: string; order_items: { line_subtotal_cents: number; vendor_orders: {
    id: string; organization_id: string; commission_cents: number; organizations: { stripe_account_id: string | null };
    orders: { id: string; order_number: string; stripe_customer_id: string | null; stripe_payment_method_id: string | null; stripe_charge_id: string | null; is_sandbox: boolean };
    deposits: { id: string; amount_cents: number; status: string; stripe_payment_intent_id: string | null }[] } } };
  const r = data as unknown as R;
  const vo = r.order_items.vendor_orders;
  return {
    bookingId: r.id, status: r.status, vendorOrderId: vo.id, organizationId: vo.organization_id, orderId: vo.orders.id,
    orderNumber: vo.orders.order_number, customerRef: vo.orders.stripe_customer_id, paymentMethod: vo.orders.stripe_payment_method_id,
    chargeId: vo.orders.stripe_charge_id, isSandbox: vo.orders.is_sandbox, stripeAccountId: vo.organizations.stripe_account_id,
    netCents: r.order_items.line_subtotal_cents - vo.commission_cents, deposit: vo.deposits[0] ?? null,
  };
}

export type HandoverNotice = "returned_late" | "not_allowed" | "not_waiting" | "no_card" | "deposit_declined" | "update_failed" | "picked_up_deposit" | "picked_up" | "not_out" | "problem_reported" | "payout_manual" | "returned_paid" | "payout_delayed";
export type HandoverResult = { ok: true; message: HandoverNotice } | { ok: false; error: HandoverNotice };

/** The signed-in user must be able to handle bookings for the booking's store. */
export async function authorize(userId: string, bookingId: string): Promise<BookingContext | null> {
  const ctx = await loadBooking(bookingId);
  if (!ctx) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("organization_members").select("role")
    .eq("organization_id", ctx.organizationId).eq("profile_id", userId).maybeSingle();
  return data && canHandleBookings(data.role as string) ? ctx : null;
}

export function stripeFor(ctx: BookingContext): Stripe {
  const { stripe, sandbox } = stripeConnect();
  if (sandbox !== ctx.isSandbox) throw new Error("order and Stripe mode differ");
  return stripe;
}

/**
 * Pick-up: hold the refundable deposit on the customer's saved card first. If the hold fails the
 * item must not be handed over, and the booking stays confirmed.
 */
export async function handOver(userId: string, bookingId: string, ticked?: Record<string, boolean>): Promise<HandoverResult> {
  const ctx = await authorize(userId, bookingId);
  if (!ctx) return { ok: false, error: "not_allowed" };
  if (ctx.status !== "confirmed") return { ok: false, error: "not_waiting" };
  const db = createSupabaseAdminClient();
  const dep = ctx.deposit;
  if (dep && dep.status !== "authorized") {
    if (!ctx.customerRef || !ctx.paymentMethod) return { ok: false, error: "no_card" };
    const stripe = stripeFor(ctx);
    try {
      const hold = await placeDepositHold(stripe, {
        amountCents: dep.amount_cents, customer: ctx.customerRef, paymentMethod: ctx.paymentMethod, orderId: ctx.orderId,
        orderNumber: ctx.orderNumber, depositId: dep.id, idempotencyKey: `deposit-${dep.id}`,
      });
      await db.rpc("record_deposit_result", { p_deposit_id: dep.id, p_payment_intent: hold.id, p_status: "authorized",
        p_expires_at: hold.expiresAt.toISOString() });
    } catch (e) {
      console.error("deposit hold failed", e);
      await db.rpc("record_deposit_result", { p_deposit_id: dep.id, p_payment_intent: null, p_status: "failed" });
      return { ok: false, error: "deposit_declined" };
    }
  }
  const { error } = await db.rpc("advance_rental_booking", { p_booking_id: bookingId, p_to: "active", p_actor: userId });
  if (error) return { ok: false, error: "update_failed" };
  await recordChecklist(ctx.organizationId, bookingId, "pickup", userId, ticked);
  return { ok: true, message: dep ? "picked_up_deposit" : "picked_up" };
}

/**
 * Return. "Good condition" releases the deposit and pays the vendor's share. "Problem" keeps
 * the deposit held and opens a case for staff (capturing a deposit needs staff approval).
 */
export async function checkIn(userId: string, bookingId: string, condition: "ok" | "problem", note: string, ticked?: Record<string, boolean>): Promise<HandoverResult> {
  const ctx = await authorize(userId, bookingId);
  if (!ctx) return { ok: false, error: "not_allowed" };
  if (ctx.status !== "active") return { ok: false, error: "not_out" };
  const db = createSupabaseAdminClient();
  await recordChecklist(ctx.organizationId, bookingId, "return", userId, ticked);

  if (condition === "problem") {
    await db.rpc("advance_rental_booking", { p_booking_id: bookingId, p_to: "returned", p_actor: userId, p_note: "returned with a reported problem" });
    await db.rpc("advance_rental_booking", { p_booking_id: bookingId, p_to: "disputed", p_actor: userId, p_note: note.slice(0, 1000) });
    await db.from("exception_items").insert({
      source: "rentals", severity: "high", title: `Problem reported at return for order ${ctx.orderNumber}`,
      related_type: "rental_booking", related_id: bookingId,
      recommended_action: "Review the vendor's report and photos while the deposit is held (holds are renewed automatically while the case is open)",
      evidence: { note: note.slice(0, 1000), deposit_status: ctx.deposit?.status ?? "none" },
    });
    return { ok: true, message: "problem_reported" };
  }

  const { error } = await db.rpc("advance_rental_booking", { p_booking_id: bookingId, p_to: "returned", p_actor: userId });
  if (error) return { ok: false, error: "update_failed" };
  const stripe = stripeFor(ctx);

  // Late return with a late fee on the listing: keep the deposit held and let staff collect the
  // fee from it through the usual case (capturing a deposit always needs staff).
  const { data: timing } = await db.from("rental_bookings")
    .select("ends_at, order_items!inner(product_offers!inner(late_fee_per_day_cents))").eq("id", bookingId).maybeSingle();
  const t = timing as unknown as { ends_at: string; order_items: { product_offers: { late_fee_per_day_cents: number } } } | null;
  const late = t ? lateFee(new Date(t.ends_at), new Date(), t.order_items.product_offers.late_fee_per_day_cents ?? 0, ctx.deposit?.amount_cents ?? 0) : null;
  if (late && late.feeCents > 0 && ctx.deposit?.status === "authorized") {
    await db.from("exception_items").insert({
      source: "rentals", severity: "medium", title: `Late return for order ${ctx.orderNumber}: ${late.daysLate} day(s)`,
      related_type: "rental_booking", related_id: bookingId,
      recommended_action: `Collect the late fee from the deposit (suggested ${(late.feeCents / 100).toFixed(2)} CAD), then release the rest`,
      evidence: { days_late: late.daysLate, fee_cents: late.feeCents, deposit_cents: ctx.deposit.amount_cents },
    });
    const paid = await payVendor(ctx, stripe, userId);
    return paid.ok ? { ok: true, message: "returned_late" } : paid;
  }

  if (ctx.deposit?.status === "authorized" && ctx.deposit.stripe_payment_intent_id) {
    try {
      await stripe.paymentIntents.cancel(ctx.deposit.stripe_payment_intent_id, {}, { idempotencyKey: `deposit-release-${ctx.deposit.id}` });
      await db.rpc("record_deposit_result", { p_deposit_id: ctx.deposit.id, p_payment_intent: null, p_status: "released" });
    } catch (e) {
      console.error("deposit release failed", e);
    }
  }
  return payVendor(ctx, stripe, userId);
}

export interface PayoutTarget {
  vendorOrderId: string; orderNumber: string; stripeAccountId: string | null; chargeId: string | null; isSandbox: boolean;
}

/**
 * Sends the vendor what they are owed for one vendor order (from the ledger). Failures never
 * throw: they open a case for staff and report "manual" or "delayed".
 */
export async function transferVendorShare(t: PayoutTarget, stripe: Stripe): Promise<"paid" | "manual" | "delayed"> {
  const db = createSupabaseAdminClient();
  const { data: due, error: dueError } = await db.rpc("vendor_amount_due", { p_vendor_order_id: t.vendorOrderId });
  if (dueError) throw new Error(dueError.message);
  const amount = due as number;
  if (amount <= 0) return "paid"; // nothing owed (e.g. fully refunded)
  if (!t.stripeAccountId || !t.chargeId) {
    await db.from("exception_items").insert({ source: "payments", severity: "medium", title: `Payout not sent for order ${t.orderNumber}`,
      related_type: "vendor_order", related_id: t.vendorOrderId, recommended_action: "Check the store's Stripe account and the order's charge" });
    return "manual";
  }
  try {
    const transfer = await stripe.transfers.create({
      amount, currency: "cad", destination: t.stripeAccountId,
      transfer_group: t.orderNumber, source_transaction: t.chargeId,
      description: `Order ${t.orderNumber}`, metadata: { vendor_order_id: t.vendorOrderId },
    }, { idempotencyKey: `transfer-${t.vendorOrderId}` });
    const { error } = await db.rpc("record_vendor_transfer", {
      p_vendor_order_id: t.vendorOrderId, p_transfer_id: transfer.id, p_amount_cents: amount, p_is_sandbox: t.isSandbox,
    });
    if (error) throw new Error(error.message);
    return "paid";
  } catch (e) {
    console.error("vendor transfer failed", e);
    await db.from("exception_items").insert({ source: "payments", severity: "high", title: `Vendor transfer failed for order ${t.orderNumber}`,
      related_type: "vendor_order", related_id: t.vendorOrderId, recommended_action: "Retry the transfer from the admin console",
      evidence: { error: e instanceof Error ? e.message.slice(0, 300) : String(e) } });
    return "delayed";
  }
}

/** Transfers what the vendor is owed for this booking's order (from the ledger), then closes the booking. */
export async function payVendor(ctx: BookingContext, stripe: Stripe, userId: string): Promise<HandoverResult> {
  const result = await transferVendorShare(ctx, stripe);
  if (result === "manual") return { ok: true, message: "payout_manual" };
  if (result === "delayed") return { ok: true, message: "payout_delayed" };
  await createSupabaseAdminClient().rpc("advance_rental_booking", { p_booking_id: ctx.bookingId, p_to: "completed", p_actor: userId });
  return { ok: true, message: "returned_paid" };
}

export interface BookingRequest {
  booking_id: string; starts_at: string; ends_at: string; order_number: string; title: string;
  subtotal_cents: number; commission_cents: number; requested_at: string;
}

/** Requests waiting for this store's answer, oldest first (RLS: members only). */
export async function listBookingRequests(organizationId: string): Promise<BookingRequest[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("vendor_orders")
    .select("commission_cents, created_at, orders(order_number, status), order_items(line_subtotal_cents, price_snapshot, rental_bookings(id, status, starts_at, ends_at))")
    .eq("organization_id", organizationId).order("created_at", { ascending: true }).limit(100);
  if (error) throw new Error(`could not load requests: ${error.message}`);
  type R = { commission_cents: number; created_at: string; orders: { order_number: string; status: string } | null;
    order_items: { line_subtotal_cents: number; price_snapshot: { title?: string }; rental_bookings: { id: string; status: string; starts_at: string; ends_at: string } | null }[] };
  return ((data ?? []) as unknown as R[])
    .filter((r) => r.orders?.status === "pending_payment")
    .flatMap((r) => r.order_items.flatMap((oi) => oi.rental_bookings?.status === "requested" ? [{
      booking_id: oi.rental_bookings.id, starts_at: oi.rental_bookings.starts_at, ends_at: oi.rental_bookings.ends_at,
      order_number: r.orders!.order_number, title: oi.price_snapshot.title ?? "", subtotal_cents: oi.line_subtotal_cents,
      commission_cents: r.commission_cents, requested_at: r.created_at,
    }] : []));
}

export type RequestNotice = "request_approved" | "request_declined" | "request_expired" | "not_allowed" | "update_failed";

/** Vendor's answer to a booking request. Approval gives the renter 24 hours to pay. */
export async function respondToRequest(userId: string, bookingId: string, approve: boolean, note: string): Promise<RequestNotice> {
  const ctx = await authorize(userId, bookingId);
  if (!ctx) return "not_allowed";
  const { data, error } = await createSupabaseAdminClient().rpc("respond_booking_request", {
    p_booking_id: bookingId, p_actor: userId, p_approve: approve, p_note: note.slice(0, 500) || null,
  });
  if (error) return error.message.includes("invalid_transition") ? "request_expired" : "update_failed";
  if (data === "approved" || data === "declined") await notifyRequestAnswered(ctx.orderId, data === "approved", note.slice(0, 500) || null);
  return data === "approved" ? "request_approved" : data === "declined" ? "request_declined" : "request_expired";
}

/** Saves the store's checklist as ticked at pick-up or return, as an inspection record. */
async function recordChecklist(organizationId: string, bookingId: string, stage: "pickup" | "return", userId: string, ticked?: Record<string, boolean>) {
  if (!ticked) return;
  const db = createSupabaseAdminClient();
  const { data } = await db.from("store_checklists").select("items").eq("organization_id", organizationId).eq("stage", stage).maybeSingle();
  const items = (data?.items as string[] | undefined) ?? [];
  if (!items.length) return;
  const checklist = Object.fromEntries(items.map((item, i) => [item, Boolean(ticked[String(i)])]));
  const { error } = await db.from("inspections").insert({
    rental_booking_id: bookingId, stage: stage === "pickup" ? "customer_receipt" : "return", checklist,
    confirmed_by_profile_id: userId, confirmed_at: new Date().toISOString(),
  });
  if (error) console.error("checklist record failed", error.message);
}
