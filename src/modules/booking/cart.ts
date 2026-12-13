import "server-only";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { openGroupSession, prepareRentalOrder, prepareSaleOrder, type CheckoutError, type PreparedOrder } from "./checkout";

export const MAX_CART_ITEMS = 10;

export interface CartLine {
  item_id: string; offer_id: string; offer_type: "rent" | "sale"; share_code: string; title: string; store_name: string; quantity: number;
  rental_start: string | null; rental_end: string | null; unit_price_cents: number | null; booking_mode: string; available: boolean;
}

export async function myCart(): Promise<CartLine[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("my_cart");
  if (error) throw new Error(error.message);
  return (data ?? []) as CartLine[];
}

export async function cartCount(): Promise<number> {
  return (await myCart().catch(() => [])).length;
}

type AddError = "listing_unavailable" | "request_only" | "cart_full" | "invalid_dates" | "invalid_quantity" | "failed";

/** Adds (or updates) an item in the signed-in person's open cart. Prices are checked at checkout. */
export async function addToCart(userId: string, input: { shareCode: string; offerType: "rent" | "sale"; start?: string; end?: string; quantity?: number }):
  Promise<AddError | null> {
  const db = await createSupabaseServerClient();
  const { data: offer } = await db.from("product_offers")
    .select("id, booking_mode, sale_price_cents, products!inner(share_code, status)")
    .eq("offer_type", input.offerType).eq("is_active", true).eq("products.share_code", input.shareCode).eq("products.status", "published").maybeSingle();
  const o = offer as unknown as { id: string; booking_mode: string; sale_price_cents: number | null } | null;
  if (!o) return "listing_unavailable";
  if (input.offerType === "rent" && o.booking_mode === "request") return "request_only";
  if (input.offerType === "sale" && !o.sale_price_cents) return "listing_unavailable"; // giveaways are claimed, not bought
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (input.offerType === "rent" && !(input.start && input.end && day.test(input.start) && day.test(input.end) && input.end > input.start)) return "invalid_dates";
  const quantity = input.offerType === "sale" ? Math.trunc(input.quantity ?? 1) : 1;
  if (quantity < 1 || quantity > 10) return "invalid_quantity";

  let { data: cart } = await db.from("carts").select("id").eq("profile_id", userId).eq("status", "open").maybeSingle();
  if (!cart) {
    const created = await db.from("carts").insert({ profile_id: userId }).select("id").single();
    if (created.error) return "failed";
    cart = created.data;
  }
  const row = { cart_id: cart!.id, offer_id: o.id, quantity,
    rental_start: input.offerType === "rent" ? input.start : null, rental_end: input.offerType === "rent" ? input.end : null };
  const { error } = await db.from("cart_items").upsert(row, { onConflict: "cart_id,offer_id" });
  if (error) return error.message.includes("cart_full") ? "cart_full" : "failed";
  return null;
}

export async function removeFromCart(itemId: string): Promise<void> {
  await (await createSupabaseServerClient()).from("cart_items").delete().eq("id", itemId);
}

export type CartCheckoutResult = { ok: true; url: string } | { ok: false; error: CheckoutError | "cart_empty"; item?: string };

/**
 * Creates one order per cart item through the same checks as single checkout (verification,
 * risk, dates, stock, tax), then one Stripe Checkout Session for all of them. If any item
 * fails, the orders already created are cancelled and nothing is charged.
 */
export async function startCartCheckout(input: { customerId: string; customerEmail: string | null; termsAccepted: boolean; locale: "en-CA" | "fr-CA"; signedName?: string | null; promoCode?: string | null }):
  Promise<CartCheckoutResult> {
  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch {
    return { ok: false, error: "payments_off" };
  }
  const lines = await myCart();
  if (lines.length === 0) return { ok: false, error: "cart_empty" };
  const db = createSupabaseAdminClient();
  const created: PreparedOrder[] = [];
  const undo = async () => { for (const o of created) await db.rpc("cancel_unpaid_order", { p_order_id: o.orderId, p_reason: "another cart item failed" }); };
  const base = { customerId: input.customerId, customerEmail: input.customerEmail, termsAccepted: input.termsAccepted, locale: input.locale, delivery: null, signedName: input.signedName ?? null, promoCode: input.promoCode ?? null, promoOptional: true };
  for (const line of lines) {
    if (!line.available) { await undo(); return { ok: false, error: "listing_unavailable", item: line.title }; }
    const r = line.offer_type === "rent"
      ? await prepareRentalOrder({ ...base, shareCode: line.share_code, start: line.rental_start!, end: line.rental_end! }, stripe, sandbox)
      : await prepareSaleOrder({ ...base, shareCode: line.share_code, quantity: line.quantity }, stripe, sandbox);
    if (!r.ok) { await undo(); return { ok: false, error: r.error, item: line.title }; }
    if (r.order.request) { created.push(r.order); await undo(); return { ok: false, error: "request_only", item: line.title }; }
    created.push(r.order);
  }
  const group = crypto.randomUUID();
  const { error } = await db.rpc("set_checkout_group", { p_order_ids: created.map((o) => o.orderId), p_group: group, p_customer: input.customerId });
  if (error) { await undo(); return { ok: false, error: "failed" }; }
  return openGroupSession(stripe, group, created, input.locale === "fr-CA", input.customerEmail);
}

/** After a paid cart: start the next one empty (the paid items are now orders). */
export async function closePaidCart(userId: string): Promise<void> {
  await (await createSupabaseServerClient()).from("carts").update({ status: "checked_out" }).eq("profile_id", userId).eq("status", "open");
}
