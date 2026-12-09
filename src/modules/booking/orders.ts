import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface MyOrder {
  id: string;
  order_number: string;
  status: string;
  subtotal_cents: number;
  fees_cents: number;
  tax_cents: number;
  deposit_hold_cents: number;
  total_charged_cents: number;
  is_sandbox: boolean;
  stripe_checkout_session_id: string | null;
  created_at: string;
  items: {
    kind: "rental" | "sale" | "giveaway"; fulfilment_id: string | null; booking_id: string | null; request: boolean; title: string; share_code: string; quantity: number; vendor_name: string;
    starts_at: string | null; ends_at: string | null; booking_status: string | null; sale_status: string | null;
  }[];
}

type Row = {
  id: string; order_number: string; status: string; subtotal_cents: number; fees_cents: number; tax_cents: number;
  deposit_hold_cents: number; total_charged_cents: number; is_sandbox: boolean; stripe_checkout_session_id: string | null; created_at: string;
  vendor_orders: {
    order_items: {
      offer_type: string; quantity: number; line_subtotal_cents: number;
      price_snapshot: { title?: string; shareCode?: string; vendorName?: string; request?: boolean };
      rental_bookings: { id: string; starts_at: string; ends_at: string; status: string } | null;
      sale_fulfilments: { id: string; status: string } | null;
    }[];
  }[];
};

/** One of the signed-in customer's orders (RLS-scoped: other people's orders return null). */
export async function getMyOrder(customerId: string, orderNumber: string): Promise<MyOrder | null> {
  if (!/^RM-[0-9A-F]{10}$/.test(orderNumber)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders")
    .select(`id, order_number, status, subtotal_cents, fees_cents, tax_cents, deposit_hold_cents, total_charged_cents, is_sandbox,
      stripe_checkout_session_id, created_at,
      vendor_orders(order_items(offer_type, quantity, line_subtotal_cents, price_snapshot, rental_bookings(id, starts_at, ends_at, status), sale_fulfilments(id, status)))`)
    .eq("order_number", orderNumber).eq("customer_profile_id", customerId).maybeSingle();
  if (error) throw new Error(`could not load order: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as Row;
  return {
    ...row,
    items: row.vendor_orders.flatMap((vo) => vo.order_items.map((oi) => ({
      kind: oi.offer_type !== "sale" ? "rental" as const : oi.line_subtotal_cents === 0 ? "giveaway" as const : "sale" as const,
      fulfilment_id: oi.sale_fulfilments?.id ?? null,
      booking_id: oi.rental_bookings?.id ?? null,
      request: oi.price_snapshot.request === true,
      quantity: oi.quantity,
      sale_status: oi.sale_fulfilments?.status ?? null,
      title: oi.price_snapshot.title ?? "",
      share_code: oi.price_snapshot.shareCode ?? "",
      starts_at: oi.rental_bookings?.starts_at ?? null,
      ends_at: oi.rental_bookings?.ends_at ?? null,
      booking_status: oi.rental_bookings?.status ?? null,
      vendor_name: oi.price_snapshot.vendorName ?? "",
    }))),
  };
}

export interface MyOrderSummary { order_number: string; status: string; total_charged_cents: number; created_at: string; title: string }

/** The signed-in customer's recent orders, newest first. */
export async function listMyOrders(customerId: string): Promise<MyOrderSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders")
    .select("order_number, status, total_charged_cents, created_at, vendor_orders(order_items(price_snapshot))")
    .eq("customer_profile_id", customerId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`could not load orders: ${error.message}`);
  type R = { order_number: string; status: string; total_charged_cents: number; created_at: string; vendor_orders: { order_items: { price_snapshot: { title?: string } }[] }[] };
  return ((data ?? []) as unknown as R[]).map((o) => ({
    order_number: o.order_number, status: o.status, total_charged_cents: o.total_charged_cents, created_at: o.created_at,
    title: o.vendor_orders[0]?.order_items[0]?.price_snapshot.title ?? "",
  }));
}

/** Cancels booking requests and approvals whose 24-hour window passed, so pages show the truth. */
export async function expireStaleRequests(): Promise<void> {
  const { error } = await createSupabaseAdminClient().rpc("expire_booking_requests");
  if (error) console.error("expire_booking_requests failed", error.message);
}

/** Same as expireStaleRequests, but reports the count and throws (scheduled job). */
export async function expireRequestsNow(): Promise<number> {
  const { data, error } = await createSupabaseAdminClient().rpc("expire_booking_requests");
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export interface MyActiveItem {
  order_number: string; order_status: string; kind: "rental" | "sale" | "giveaway"; title: string; vendor_name: string;
  starts_at: string | null; ends_at: string | null; booking_status: string | null; sale_status: string | null; request: boolean;
}

const OPEN_BOOKING = new Set(["requested", "pending_verification", "pending_payment", "confirmed", "preparing", "dispatched", "active", "return_due"]);

/** The signed-in customer's items still in motion (requests, upcoming and current rentals, purchases to pick up), soonest first. */
export async function listMyActiveItems(customerId: string): Promise<MyActiveItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders")
    .select(`order_number, status, created_at,
      vendor_orders(order_items(offer_type, line_subtotal_cents, price_snapshot, rental_bookings(id, starts_at, ends_at, status), sale_fulfilments(id, status)))`)
    .eq("customer_profile_id", customerId).in("status", ["pending_payment", "pending_verification", "confirmed", "partially_fulfilled"])
    .order("created_at", { ascending: false }).limit(30);
  if (error) throw new Error(`could not load active orders: ${error.message}`);
  type R = { order_number: string; status: string; created_at: string; vendor_orders: Row["vendor_orders"] };
  return ((data ?? []) as unknown as R[]).flatMap((o) => o.vendor_orders.flatMap((vo) => vo.order_items.flatMap((oi) => {
    const kind = oi.offer_type !== "sale" ? "rental" as const : oi.line_subtotal_cents === 0 ? "giveaway" as const : "sale" as const;
    const open = oi.rental_bookings ? OPEN_BOOKING.has(oi.rental_bookings.status) : oi.sale_fulfilments?.status === "confirmed";
    if (!open) return [];
    return [{
      order_number: o.order_number, order_status: o.status, kind, title: oi.price_snapshot.title ?? "", vendor_name: oi.price_snapshot.vendorName ?? "",
      starts_at: oi.rental_bookings?.starts_at ?? null, ends_at: oi.rental_bookings?.ends_at ?? null,
      booking_status: oi.rental_bookings?.status ?? null, sale_status: oi.sale_fulfilments?.status ?? null, request: oi.price_snapshot.request === true,
    }];
  }))).sort((a, b) => (a.starts_at ?? "9").localeCompare(b.starts_at ?? "9"));
}
