import "server-only";
import { runAutomations } from "@/modules/vendors/automations";
import { siteUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { coverageLabel } from "@/modules/protection/insurance-schema";
import { sendEmail, type Recipient } from "./email";
import type { OrderFacts } from "./templates";
import { preview } from "@/modules/messages/schema";

/** Order emails: who gets what after each step. All functions are best-effort and never throw. */

interface OrderContext { facts: OrderFacts; orderId: string; customerId: string; orgId: string }

async function loadOrder(orderId: string): Promise<OrderContext | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("orders")
    .select("id, order_number, customer_profile_id, total_charged_cents, vendor_orders(organization_id, organizations(display_name), order_items(price_snapshot))")
    .eq("id", orderId).maybeSingle();
  type R = { id: string; order_number: string; customer_profile_id: string; total_charged_cents: number;
    vendor_orders: { organization_id: string; organizations: { display_name: string } | null; order_items: { price_snapshot: Record<string, unknown> }[] }[] };
  const o = data as unknown as R | null;
  const vo = o?.vendor_orders[0];
  const snap = vo?.order_items[0]?.price_snapshot;
  if (!o || !vo || !snap) return null;
  const kind = snap.kind === "giveaway" ? "giveaway" : snap.kind === "sale" ? "sale" : "rental";
  return {
    orderId: o.id, customerId: o.customer_profile_id, orgId: vo.organization_id,
    facts: {
      orderNumber: o.order_number, kind, title: String(snap.title ?? ""), storeName: vo.organizations?.display_name ?? String(snap.vendorName ?? ""),
      start: typeof snap.start === "string" ? snap.start : null, end: typeof snap.end === "string" ? snap.end : null, totalCents: o.total_charged_cents,
    },
  };
}

async function customer(profileId: string): Promise<Recipient | null> {
  const { data } = await createSupabaseAdminClient().rpc("email_recipient", { p_profile: profileId });
  return ((data ?? []) as Recipient[])[0] ?? null;
}

async function storeTeam(orgId: string): Promise<Recipient[]> {
  const { data } = await createSupabaseAdminClient().rpc("store_email_recipients", { p_org: orgId });
  return (data ?? []) as Recipient[];
}

const orderUrl = (n: string) => `${siteUrl()}/orders/${n}`;
const storeOrdersUrl = (org: string) => `${siteUrl()}/sell/orders?store=${org}`;

async function safely(label: string, fn: () => Promise<void>) {
  try { await fn(); } catch (e) { console.error(`notification ${label} failed`, e); }
}

/** Paid (or claimed, for giveaways): receipt to the customer, heads-up to the store. */
export function notifyOrderConfirmed(orderId: string) {
  return safely("order_confirmed", async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    const c = await customer(ctx.customerId);
    if (c) await sendEmail({ dedupeKey: `${orderId}:confirmed:customer`, to: c, relatedType: "order", relatedId: orderId,
      email: { template: "order_confirmed_customer", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber) } });
    for (const s of await storeTeam(ctx.orgId)) {
      await sendEmail({ dedupeKey: `${orderId}:confirmed:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
        email: { template: "order_confirmed_store", order: ctx.facts, url: storeOrdersUrl(ctx.orgId) } });
    }
    await runAutomations(orderId, "order_confirmed");
  });
}

export function notifyRequestReceived(orderId: string) {
  return safely("request_received", async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    for (const s of await storeTeam(ctx.orgId)) {
      await sendEmail({ dedupeKey: `${orderId}:request:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
        email: { template: "request_received_store", order: ctx.facts, url: storeOrdersUrl(ctx.orgId) } });
    }
    await runAutomations(orderId, "booking_request_received");
  });
}

export function notifyRequestAnswered(orderId: string, approved: boolean, note: string | null) {
  return safely("request_answered", async () => {
    const ctx = await loadOrder(orderId);
    const c = ctx && (await customer(ctx.customerId));
    if (!ctx || !c) return;
    await sendEmail({ dedupeKey: `${orderId}:request_${approved ? "approved" : "declined"}`, to: c, relatedType: "order", relatedId: orderId,
      email: { template: approved ? "request_approved_customer" : "request_declined_customer", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), note } });
  });
}

export function notifyOrderCancelled(orderId: string, by: "customer" | "vendor", refundCents: number, reason: string | null) {
  return safely("order_cancelled", async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    const c = await customer(ctx.customerId);
    if (c) await sendEmail({ dedupeKey: `${orderId}:cancelled:customer`, to: c, relatedType: "order", relatedId: orderId,
      email: { template: "order_cancelled_customer", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), by, refundCents, reason } });
    for (const s of await storeTeam(ctx.orgId)) {
      await sendEmail({ dedupeKey: `${orderId}:cancelled:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
        email: { template: "order_cancelled_store", order: ctx.facts, url: storeOrdersUrl(ctx.orgId), by, refundCents, reason } });
    }
  });
}

/** A giveaway claim was released: tell the other side. */
export function notifyGiveawayReleased(orderId: string, by: "giver" | "claimer" | "expired") {
  return safely("giveaway_released", async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    if (by === "expired") {
      const c = await customer(ctx.customerId);
      if (c) await sendEmail({ dedupeKey: `${orderId}:expired:customer`, to: c, relatedType: "order", relatedId: orderId,
        email: { template: "giveaway_released", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), by, toGiver: false } });
      for (const s of await storeTeam(ctx.orgId)) {
        await sendEmail({ dedupeKey: `${orderId}:expired:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
          email: { template: "giveaway_released", order: ctx.facts, url: storeOrdersUrl(ctx.orgId), by, toGiver: true } });
      }
    } else if (by === "giver") {
      const c = await customer(ctx.customerId);
      if (c) await sendEmail({ dedupeKey: `${orderId}:released:customer`, to: c, relatedType: "order", relatedId: orderId,
        email: { template: "giveaway_released", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), by, toGiver: false } });
    } else {
      for (const s of await storeTeam(ctx.orgId)) {
        await sendEmail({ dedupeKey: `${orderId}:released:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
          email: { template: "giveaway_released", order: ctx.facts, url: storeOrdersUrl(ctx.orgId), by, toGiver: true } });
      }
    }
  });
}

export function notifyCertificateReviewed(certificateId: string, decision: "verify" | "reject" | "revoke", note: string | null) {
  return safely("certificate_reviewed", async () => {
    const db = createSupabaseAdminClient();
    const { data } = await db.from("vendor_insurance_certificates")
      .select("organization_id, coverage_type, organizations(display_name)").eq("id", certificateId).maybeSingle();
    const c = data as unknown as { organization_id: string; coverage_type: string; organizations: { display_name: string } | null } | null;
    if (!c) return;
    for (const s of await storeTeam(c.organization_id)) {
      await sendEmail({ dedupeKey: `${certificateId}:${decision}:${s.profile_id}`, to: s, relatedType: "vendor_insurance_certificate", relatedId: certificateId,
        email: { template: "certificate_reviewed_store", storeName: c.organizations?.display_name ?? "", decision, coverage: coverageLabel(c.coverage_type), note,
          url: `${siteUrl()}/sell/insurance?store=${c.organization_id}` } });
    }
  });
}

/** Day-before / same-day rental reminders. Keyed per booking, kind and date, so reruns send nothing new. */
export function notifyRentalReminder(orderId: string, bookingId: string, kind: "pickup" | "return", dueOn: string) {
  return safely(`${kind}_reminder`, async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    const key = `${bookingId}:${kind}_reminder:${dueOn}`;
    const c = await customer(ctx.customerId);
    if (c) await sendEmail({ dedupeKey: `${key}:customer`, to: c, relatedType: "order", relatedId: orderId,
      email: { template: kind === "pickup" ? "pickup_reminder_customer" : "return_reminder_customer", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), dueOn } });
    if (kind === "pickup") {
      for (const s of await storeTeam(ctx.orgId)) {
        await sendEmail({ dedupeKey: `${key}:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
          email: { template: "pickup_reminder_store", order: ctx.facts, url: storeOrdersUrl(ctx.orgId), dueOn } });
      }
    }
  });
}

/** A rental that wasn't returned on time: one nudge to each side per booking. */
export function notifyRentalOverdue(orderId: string, bookingId: string, dueOn: string) {
  return safely("rental_overdue", async () => {
    const ctx = await loadOrder(orderId);
    if (!ctx) return;
    const c = await customer(ctx.customerId);
    if (c) await sendEmail({ dedupeKey: `${bookingId}:overdue:${dueOn}:customer`, to: c, relatedType: "order", relatedId: orderId,
      email: { template: "overdue_customer", order: ctx.facts, url: orderUrl(ctx.facts.orderNumber), dueOn } });
    for (const s of await storeTeam(ctx.orgId)) {
      await sendEmail({ dedupeKey: `${bookingId}:overdue:${dueOn}:store:${s.profile_id}`, to: s, relatedType: "order", relatedId: orderId,
        email: { template: "overdue_store", order: ctx.facts, url: storeOrdersUrl(ctx.orgId), dueOn } });
    }
  });
}

/** Order id for a booking or a sale/giveaway line, for callers that only hold those. */
export async function orderIdForFulfilment(fulfilmentId: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient().from("sale_fulfilments")
    .select("order_items!inner(vendor_orders!inner(order_id))").eq("id", fulfilmentId).maybeSingle();
  return (data as unknown as { order_items: { vendor_orders: { order_id: string } } } | null)?.order_items.vendor_orders.order_id ?? null;
}

/** A new order message: email the other side, at most once per 15 minutes per person and conversation. */
export function notifyNewMessage(vendorOrderId: string, fromSide: "customer" | "store", body: string) {
  return safely("new_message", async () => {
    const { data: vo } = await createSupabaseAdminClient().from("vendor_orders").select("order_id").eq("id", vendorOrderId).maybeSingle();
    const ctx = vo && (await loadOrder(vo.order_id as string));
    if (!ctx) return;
    const bucket = Math.floor(Date.now() / 900_000);
    const text = preview(body);
    if (fromSide === "customer") {
      for (const s of await storeTeam(ctx.orgId)) {
        await sendEmail({ dedupeKey: `${vendorOrderId}:message:${s.profile_id}:${bucket}`, to: s, relatedType: "vendor_order", relatedId: vendorOrderId,
          email: { template: "new_message", order: ctx.facts, url: `${siteUrl()}/sell/messages/${ctx.facts.orderNumber}`, toStore: true, preview: text } });
      }
    } else {
      const c = await customer(ctx.customerId);
      if (c) await sendEmail({ dedupeKey: `${vendorOrderId}:message:${c.profile_id}:${bucket}`, to: c, relatedType: "vendor_order", relatedId: vendorOrderId,
        email: { template: "new_message", order: ctx.facts, url: `${orderUrl(ctx.facts.orderNumber)}#messages`, toStore: false, preview: text } });
    }
  });
}

/** Carts left untouched for a day get one reminder email (carts_to_remind marks them). */
export async function notifyAbandonedCarts(): Promise<number> {
  const { data, error } = await createSupabaseAdminClient().rpc("carts_to_remind");
  if (error) { console.error("cart reminders failed", error.message); return 0; }
  const carts = (data ?? []) as { cart_id: string; profile_id: string; items: number }[];
  for (const c of carts) {
    await safely("cart_reminder", async () => {
      const to = await customer(c.profile_id);
      if (to) await sendEmail({ dedupeKey: `cart_reminder:${c.cart_id}`, to, email: { template: "cart_reminder", items: c.items, url: `${siteUrl()}/cart` }, relatedType: "cart", relatedId: c.cart_id });
    });
  }
  return carts.length;
}
