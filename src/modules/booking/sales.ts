import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { canHandleBookings, transferVendorShare } from "./handover";

export interface VendorSale {
  fulfilment_id: string;
  sale_status: string;
  order_number: string;
  ordered_at: string;
  title: string;
  quantity: number;
  subtotal_cents: number;
  commission_cents: number;
  giveaway: boolean;
  /** Set when the customer chose delivery. */
  delivery: { orderId: string; feeCents: number } | null;
}

type Row = {
  commission_cents: number; created_at: string; fulfilment_method: string; delivery_fee_cents: number;
  orders: { id: string; order_number: string; status: string } | null;
  order_items: { quantity: number; line_subtotal_cents: number; price_snapshot: { title?: string }; sale_fulfilments: { id: string; status: string } | null }[];
};

/** Paid sales for a store, newest first (RLS: members only). */
export async function listVendorSales(organizationId: string): Promise<VendorSale[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("vendor_orders")
    .select("commission_cents, created_at, fulfilment_method, delivery_fee_cents, orders(id, order_number, status), order_items(quantity, line_subtotal_cents, price_snapshot, sale_fulfilments(id, status))")
    .eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(`could not load sales: ${error.message}`);
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.orders && r.orders.status !== "pending_payment" && r.orders.status !== "cancelled")
    .flatMap((r) => r.order_items.flatMap((oi) => oi.sale_fulfilments ? [{
      fulfilment_id: oi.sale_fulfilments.id,
      sale_status: oi.sale_fulfilments.status,
      order_number: r.orders!.order_number,
      ordered_at: r.created_at,
      title: oi.price_snapshot.title ?? "",
      quantity: oi.quantity,
      subtotal_cents: oi.line_subtotal_cents,
      commission_cents: r.commission_cents,
      giveaway: oi.line_subtotal_cents === 0,
      delivery: r.fulfilment_method === "local_delivery" ? { orderId: r.orders!.id, feeCents: r.delivery_fee_cents } : null,
    }] : []));
}

export type SaleNotice = "not_allowed" | "sale_not_waiting" | "update_failed" | "sold_paid" | "sold_payout_manual" | "sold_payout_delayed" | "given_away" | "claim_released";

interface SaleContext {
  fulfilmentId: string; status: string; vendorOrderId: string; organizationId: string; orderNumber: string; orderStatus: string;
  chargeId: string | null; isSandbox: boolean; stripeAccountId: string | null; free: boolean;
}

async function loadSale(fulfilmentId: string): Promise<SaleContext | null> {
  const { data } = await createSupabaseAdminClient().from("sale_fulfilments")
    .select(`id, status, order_items!inner(line_subtotal_cents, vendor_orders!inner(id, organization_id, organizations!inner(stripe_account_id),
      orders!inner(order_number, status, stripe_charge_id, is_sandbox)))`)
    .eq("id", fulfilmentId).maybeSingle();
  if (!data) return null;
  type R = { id: string; status: string; order_items: { line_subtotal_cents: number; vendor_orders: { id: string; organization_id: string;
    organizations: { stripe_account_id: string | null }; orders: { order_number: string; status: string; stripe_charge_id: string | null; is_sandbox: boolean } } } };
  const r = data as unknown as R;
  const vo = r.order_items.vendor_orders;
  return {
    fulfilmentId: r.id, status: r.status, vendorOrderId: vo.id, organizationId: vo.organization_id,
    orderNumber: vo.orders.order_number, orderStatus: vo.orders.status, chargeId: vo.orders.stripe_charge_id,
    isSandbox: vo.orders.is_sandbox, stripeAccountId: vo.organizations.stripe_account_id, free: r.order_items.line_subtotal_cents === 0,
  };
}

/** The customer collected their purchase: stock goes down and the vendor is paid their share. */
export async function completeSalePickup(userId: string, fulfilmentId: string): Promise<{ ok: true; message: SaleNotice } | { ok: false; error: SaleNotice }> {
  const ctx = await loadSale(fulfilmentId);
  if (!ctx) return { ok: false, error: "not_allowed" };
  const supabase = await createSupabaseServerClient();
  const { data: member } = await supabase.from("organization_members").select("role")
    .eq("organization_id", ctx.organizationId).eq("profile_id", userId).maybeSingle();
  if (!member || !canHandleBookings(member.role as string)) return { ok: false, error: "not_allowed" };
  if (ctx.status !== "confirmed") return { ok: false, error: "sale_not_waiting" };

  // Giveaways: nothing was paid, so there's nothing to transfer.
  if (ctx.free) {
    const { error } = await createSupabaseAdminClient().rpc("complete_sale_pickup", { p_fulfilment_id: fulfilmentId, p_actor: userId, p_note: "giveaway picked up" });
    if (error) return { ok: false, error: error.message.includes("invalid_transition") ? "sale_not_waiting" : "update_failed" };
    return { ok: true, message: "given_away" };
  }
  const { stripe, sandbox } = stripeConnect();
  if (sandbox !== ctx.isSandbox) throw new Error("order and Stripe mode differ");
  const { error } = await createSupabaseAdminClient().rpc("complete_sale_pickup", { p_fulfilment_id: fulfilmentId, p_actor: userId });
  if (error) return { ok: false, error: error.message.includes("invalid_transition") ? "sale_not_waiting" : "update_failed" };

  const paid = await transferVendorShare(ctx, stripe);
  return { ok: true, message: paid === "paid" ? "sold_paid" : paid === "manual" ? "sold_payout_manual" : "sold_payout_delayed" };
}
