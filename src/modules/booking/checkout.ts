import { getListingPricing } from "@/modules/pricing/extras";
import { priceAddons } from "@/modules/pricing/addons";
import { normalizePromo, promoDiscount, redeemPromo } from "@/modules/pricing/promo";
import { getListingAddons, getListingAgreement } from "./rental-extras";
import { bulkDiscount } from "@/modules/pricing/bulk";
import "server-only";
import { checkoutRisk } from "@/modules/trust/risk-check";
import { notifyOrderConfirmed, notifyRequestReceived } from "@/modules/notifications/events";
import { formatCad } from "@/modules/sharing/format";
import type Stripe from "stripe";
import { siteUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { COMMISSION_BPS, orderSplit } from "@/modules/payments/commission";
import { stripeConnect } from "@/modules/payments/stripe-client";
import { paymentReference } from "@/modules/payments/reference";
import { calculateRentalTax, recordTaxTransaction, type TaxResult } from "@/modules/payments/tax";
import { getPublicListing } from "@/modules/sharing/queries";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";
import { evaluateCustomerEligibility, type VerificationKind, type VerificationLevel } from "@/modules/trust/levels";
import { checkRentalDates, todayInMoncton } from "./dates";
import { attachDelivery, quoteDelivery, type DeliveryQuote } from "./delivery";
import type { DeliveryAddress } from "./delivery-schema";

type Delivery = { address: DeliveryAddress; quote: Extract<DeliveryQuote, { ok: true }> };

/** Prices delivery when the customer chose it; null for pick-up. */
async function priceDelivery(shareCode: string, address: DeliveryAddress | null | undefined):
  Promise<{ ok: true; delivery: Delivery | null } | { ok: false; error: CheckoutError }> {
  if (!address) return { ok: true, delivery: null };
  const quote = await quoteDelivery(shareCode, address);
  if (!quote.ok) return { ok: false, error: quote.error };
  return { ok: true, delivery: { address, quote } };
}

/** Adds delivery to the order just created; cancels it if that fails. Returns the fee added. */
async function addDelivery(orderId: string, d: Delivery | null): Promise<{ ok: true; feeCents: number } | { ok: false; error: CheckoutError }> {
  if (!d) return { ok: true, feeCents: 0 };
  const problem = await attachDelivery(orderId, d.address, d.quote);
  if (!problem) return { ok: true, feeCents: d.quote.feeCents };
  await createSupabaseAdminClient().rpc("cancel_unpaid_order", { p_order_id: orderId, p_reason: "delivery could not be added" });
  return { ok: false, error: dbError(problem) };
}

export const CHECKOUT_ERRORS = [
  "invalid_dates", "in_past", "too_far", "below_minimum", "above_maximum", "closed_day", "invalid_addons", "agreement_required", "agreement_changed", "promo_invalid", "account_suspended",
  "listing_unavailable", "vendor_not_payable", "request_only", "own_listing", "insufficient_inventory", "payments_off", "verification_required", "id_required", "under_review",
  "invalid_quantity", "price_changed", "instant_only", "request_expired", "not_approved",
  "no_delivery", "outside_delivery_area", "invalid_address", "failed",
] as const;
export type CheckoutError = (typeof CHECKOUT_ERRORS)[number];

const HOLD_MINUTES = 35;          // the dates stay held a little longer than the Stripe session
const SESSION_MINUTES = 30;       // Stripe's minimum session lifetime
export const MAX_SALE_QUANTITY = 10;

function dbError(message: string): CheckoutError {
  const known = CHECKOUT_ERRORS.find((c) => message.includes(c));
  return known ?? "failed";
}

/**
 * Holds the dates, creates the pending order and opens a Stripe Checkout Session for it.
 * Separate charges and transfers: the platform takes the payment now and transfers the
 * vendor's share after the rental (transfer_group = order number).
 */
export async function startRentalCheckout(input: RentalInput): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch {
    return { ok: false, error: "payments_off" };
  }
  const prepared = await prepareRentalOrder(input, stripe, sandbox);
  if (!prepared.ok) return prepared;
  const o = prepared.order;
  // The vendor answers first; the renter pays from their order page once approved.
  if (o.request) {
    await notifyRequestReceived(o.orderId);
    return { ok: true, url: `/orders/${o.orderNumber}` };
  }
  return openCheckoutSession(stripe, o);
}

type RentalInput = {
  customerId: string; customerEmail: string | null; termsAccepted: boolean; locale: "en-CA" | "fr-CA"; shareCode: string; start: string; end: string;
  delivery?: DeliveryAddress | null;
  /** Add-ons the customer picked: priced from the store's list here, never from the browser. */
  addons?: { id: string; qty: number }[];
  /** Name the customer typed to sign the store's rental agreement (when the store has one). */
  signedName?: string | null;
  /** Hash of the agreement text the customer saw; must match the current version. */
  agreementSha?: string | null;
  /** Store promo code; checked and priced by the database. */
  promoCode?: string | null;
  /** In a cart, a code from another store is ignored instead of refused. */
  promoOptional?: boolean;
};
type SaleInput = {
  customerId: string; customerEmail: string | null; termsAccepted: boolean; locale: "en-CA" | "fr-CA"; shareCode: string; quantity: number;
  delivery?: DeliveryAddress | null;
  promoCode?: string | null;
  promoOptional?: boolean;
};

/** A pending order created and priced, ready to be paid (alone or with others in a cart). */
export interface PreparedOrder {
  orderId: string; orderNumber: string; totalCents: number; tax: TaxResult; fr: boolean; customerEmail: string | null;
  name: string; description: string; quantity: number; saveCard: boolean; submitMessage: string | null; request: boolean;
}
type Prepared = { ok: true; order: PreparedOrder } | { ok: false; error: CheckoutError };

/** Checks, prices and creates a pending rental order (dates held). No Stripe session yet. */
export async function prepareRentalOrder(input: RentalInput, stripe: Stripe, sandbox: boolean): Promise<Prepared> {
  const listing = await getPublicListing(input.shareCode);
  if (!listing || listing.daily_rate_cents == null) return { ok: false, error: "listing_unavailable" };
  // On-request listings: hold the dates and send the vendor a request instead of taking payment.
  const request = listing.booking_mode === "request";
  const extras = await getListingPricing(input.shareCode);
  const check = checkRentalDates(listing, input.start, input.end, todayInMoncton(), extras);
  if (check.kind === "none") return { ok: false, error: "invalid_dates" };
  if (check.kind === "error") return { ok: false, error: check.code };

  const { quote } = check;
  const [addonList, agreement] = await Promise.all([getListingAddons(input.shareCode), getListingAgreement(input.shareCode)]);
  const addons = priceAddons(addonList, input.addons ?? [], quote.rentalDays);
  if ("error" in addons) return { ok: false, error: "invalid_addons" };
  if (agreement) {
    if (!input.signedName || input.signedName.trim().length < 2) return { ok: false, error: "agreement_required" };
    if (input.agreementSha && input.agreementSha !== agreement.body_sha256) return { ok: false, error: "agreement_changed" };
  }
  const beforePromo = quote.subtotalCents + addons.cents;
  const code = normalizePromo(input.promoCode);
  const promo = await promoDiscount(input.shareCode, code, beforePromo, input.customerId, "rent");
  if (code && !promo?.cents && !input.promoOptional) return { ok: false, error: "promo_invalid" };
  const rentalSubtotal = beforePromo - (promo?.cents ?? 0);
  const split = orderSplit(rentalSubtotal, await commissionBps(input.shareCode));
  const db = createSupabaseAdminClient();

  // Trust rules (src/modules/trust/levels.ts): renting needs phone + address, and ID above the
  // value threshold or in stricter categories. The deposit stands in for the item's value.
  const { data: category } = await db.from("categories").select("min_customer_verification_level, is_high_risk")
    .eq("slug", listing.category_slug).single();
  const kinds = await verifiedKindsForCheckout(input.customerId, sandbox);
  const verdict = evaluateCustomerEligibility(
    { registered: true, termsAccepted: input.termsAccepted, verified: new Set(kinds as VerificationKind[]) },
    { offerType: "rent", valueCents: quote.depositCents,
      categoryMinLevel: (category?.min_customer_verification_level ?? 1) as VerificationLevel, categoryHighRisk: Boolean(category?.is_high_risk) },
  );
  if (verdict.outcome !== "proceed") return { ok: false, error: verdict.requiredLevel >= 3 && verdict.currentLevel === 2 ? "id_required" : "verification_required" };
  if (await checkoutRisk({ customerId: input.customerId, shareCode: input.shareCode, offerType: "rent", valueCents: quote.depositCents }) === "under_review") {
    return { ok: false, error: "under_review" };
  }

  const priced = await priceDelivery(input.shareCode, input.delivery);
  if (!priced.ok) return priced;
  const deliveryFee = priced.delivery?.quote.feeCents ?? 0;

  let tax: TaxResult;
  try {
    tax = await calculateRentalTax(stripe, input.shareCode, rentalSubtotal + deliveryFee + split.customerFeeCents);
  } catch (e) {
    console.error("tax calculation failed", e);
    return { ok: false, error: "failed" };
  }
  const { data, error } = await db.rpc("create_rental_order", {
    p_customer: input.customerId,
    p_share_code: input.shareCode,
    p_start: check.start,
    p_end: check.end,
    p_quantity: 1,
    p_price_snapshot: { ...quote, subtotalCents: rentalSubtotal, ...(addons.lines.length ? { addons: addons.lines, addonsCents: addons.cents } : {}),
      ...(promo?.cents ? { promoCode: code, promoCents: promo.cents } : {}),
      ...(agreement ? { agreementVersion: agreement.version } : {}), request, title: listing.title, shareCode: listing.share_code, vendorName: listing.vendor_name, start: check.start, end: check.end, commissionCents: split.commissionCents, customerFeeCents: split.customerFeeCents, taxCents: tax.taxCents, taxLabel: tax.label,
      ...(priced.delivery ? { deliveryFeeCents: deliveryFee, deliveryCity: priced.delivery.address.city } : {}) },
    p_subtotal_cents: rentalSubtotal,
    p_deposit_cents: quote.depositCents,
    p_commission_cents: split.commissionCents,
    p_customer_fee_cents: split.customerFeeCents,
    p_is_sandbox: sandbox,
    p_hold_minutes: HOLD_MINUTES,
    p_tax_cents: tax.taxCents,
    p_tax_calculation: tax.calculationId,
    p_request: request,
  }).single<{ order_id: string; order_number: string; total_cents: number }>();
  if (error || !data) return { ok: false, error: dbError(error?.message ?? "") };
  const added = await addDelivery(data.order_id, priced.delivery);
  if (!added.ok) return added;
  if (promo?.cents && code) await redeemPromo(data.order_id, promo.organizationId, code, input.customerId, promo.cents);
  if (agreement) {
    const { error: signError } = await db.rpc("record_agreement_signature", { p_order: data.order_id, p_agreement: agreement.id,
      p_customer: input.customerId, p_name: input.signedName!.trim().slice(0, 120), p_sha: agreement.body_sha256 });
    if (signError) {
      await db.rpc("cancel_unpaid_order", { p_order_id: data.order_id, p_reason: "agreement signature failed" });
      return { ok: false, error: "agreement_changed" };
    }
  }

  const fr = input.locale === "fr-CA";
  return { ok: true, order: {
    orderId: data.order_id, orderNumber: data.order_number, totalCents: data.total_cents + added.feeCents, tax, fr, customerEmail: input.customerEmail,
    name: listing.title, quantity: 1, request,
    description: (fr ? `Location du ${check.start} au ${check.end} chez ${listing.vendor_name}` : `Rental ${check.start} to ${check.end} from ${listing.vendor_name}`)
      + deliveryNote(added.feeCents, priced.delivery, fr),
    // Saves the card so the refundable deposit can be held at pick-up (card holds last ~7 days).
    saveCard: true,
    submitMessage: quote.depositCents > 0 ? (fr
      ? `Votre carte est enregistrée. Le dépôt remboursable de ${formatCad(quote.depositCents, "fr-CA")} sera retenu (pas débité) à la prise en charge, puis libéré au retour.`
      : `Your card is saved. The refundable ${formatCad(quote.depositCents, "en-CA")} deposit is held (not charged) at pick-up and released on return.`) : null,
  } };
}

/**
 * "Buy now" for pick-up: holds the units, creates the pending order and opens Stripe Checkout.
 * The vendor is paid their share once the customer picks the item up.
 */
export async function startSaleCheckout(input: SaleInput): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch {
    return { ok: false, error: "payments_off" };
  }
  const prepared = await prepareSaleOrder(input, stripe, sandbox);
  return prepared.ok ? openCheckoutSession(stripe, prepared.order) : prepared;
}

/** Checks, prices and creates a pending sale order (units held). No Stripe session yet. */
export async function prepareSaleOrder(input: SaleInput, stripe: Stripe, sandbox: boolean): Promise<Prepared> {
  const quantity = Math.trunc(input.quantity);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_SALE_QUANTITY) return { ok: false, error: "invalid_quantity" };
  const listing = await getPublicListing(input.shareCode);
  if (!listing || !listing.sale_price_cents) return { ok: false, error: "listing_unavailable" }; // none, or a $0 giveaway
  const gross = listing.sale_price_cents * quantity;
  const bulk = bulkDiscount(gross, quantity, (await getListingPricing(input.shareCode)).bulkDiscounts);
  const code = normalizePromo(input.promoCode);
  const promo = await promoDiscount(input.shareCode, code, gross - bulk.cents, input.customerId, "sale");
  if (code && !promo?.cents && !input.promoOptional) return { ok: false, error: "promo_invalid" };
  const subtotal = gross - bulk.cents - (promo?.cents ?? 0);
  if (subtotal <= 0) return { ok: false, error: "promo_invalid" };
  const split = orderSplit(subtotal, await commissionBps(input.shareCode));
  const db = createSupabaseAdminClient();

  // Purchases need a confirmed account; ID above the sale threshold or in stricter categories.
  const { data: category } = await db.from("categories").select("min_customer_verification_level, is_high_risk")
    .eq("slug", listing.category_slug).single();
  const kinds = await verifiedKindsForCheckout(input.customerId, sandbox);
  const verdict = evaluateCustomerEligibility(
    { registered: true, termsAccepted: input.termsAccepted, verified: new Set(kinds as VerificationKind[]) },
    { offerType: "sale", valueCents: subtotal,
      categoryMinLevel: (category?.min_customer_verification_level ?? 1) as VerificationLevel, categoryHighRisk: Boolean(category?.is_high_risk) },
  );
  if (verdict.outcome !== "proceed") return { ok: false, error: verdict.requiredLevel >= 3 && verdict.currentLevel === 2 ? "id_required" : "verification_required" };
  if (await checkoutRisk({ customerId: input.customerId, shareCode: input.shareCode, offerType: "sale", valueCents: subtotal }) === "under_review") {
    return { ok: false, error: "under_review" };
  }

  const priced = await priceDelivery(input.shareCode, input.delivery);
  if (!priced.ok) return priced;
  const deliveryFee = priced.delivery?.quote.feeCents ?? 0;

  let tax: TaxResult;
  try {
    tax = await calculateRentalTax(stripe, input.shareCode, subtotal + deliveryFee + split.customerFeeCents);
  } catch (e) {
    console.error("tax calculation failed", e);
    return { ok: false, error: "failed" };
  }
  const { data, error } = await db.rpc("create_sale_order", {
    p_customer: input.customerId,
    p_share_code: input.shareCode,
    p_quantity: quantity,
    p_price_snapshot: { kind: "sale", unitPriceCents: listing.sale_price_cents, quantity, subtotalCents: subtotal,
      ...(bulk.cents ? { bulkDiscountPercent: bulk.percent, bulkDiscountCents: bulk.cents } : {}),
      ...(promo?.cents ? { promoCode: code, promoCents: promo.cents } : {}), title: listing.title, shareCode: listing.share_code, vendorName: listing.vendor_name, commissionCents: split.commissionCents, customerFeeCents: split.customerFeeCents, taxCents: tax.taxCents, taxLabel: tax.label,
      ...(priced.delivery ? { deliveryFeeCents: deliveryFee, deliveryCity: priced.delivery.address.city } : {}) },
    p_subtotal_cents: subtotal,
    p_commission_cents: split.commissionCents,
    p_customer_fee_cents: split.customerFeeCents,
    p_is_sandbox: sandbox,
    p_hold_minutes: HOLD_MINUTES,
    p_tax_cents: tax.taxCents,
    p_tax_calculation: tax.calculationId,
    p_promo_code: promo?.cents ? code : null,
  }).single<{ order_id: string; order_number: string; total_cents: number }>();
  if (error || !data) return { ok: false, error: dbError(error?.message ?? "") };
  const added = await addDelivery(data.order_id, priced.delivery);
  if (!added.ok) return added;
  if (promo?.cents && code) await redeemPromo(data.order_id, promo.organizationId, code, input.customerId, promo.cents);

  const fr = input.locale === "fr-CA";
  const delivered = Boolean(priced.delivery);
  return { ok: true, order: {
    orderId: data.order_id, orderNumber: data.order_number, totalCents: data.total_cents + added.feeCents, tax, fr, customerEmail: input.customerEmail,
    name: listing.title, quantity, request: false,
    description: delivered
      ? (fr ? `Achat chez ${listing.vendor_name}` : `Purchase from ${listing.vendor_name}`) + deliveryNote(added.feeCents, priced.delivery, fr)
      : (fr ? `Achat, à récupérer chez ${listing.vendor_name}` : `Purchase, pick up from ${listing.vendor_name}`),
    saveCard: false,
    submitMessage: delivered
      ? (fr ? `${listing.vendor_name} vous livre l'article et vous contactera pour l'heure.` : `${listing.vendor_name} delivers the item and will be in touch about the time.`)
      : (fr ? `Vous récupérez l'article chez ${listing.vendor_name}. Le vendeur vous contactera.` : `You pick the item up from ${listing.vendor_name}. The vendor will be in touch.`),
  } };
}

function deliveryNote(feeCents: number, d: Delivery | null, fr: boolean): string {
  if (!d) return "";
  const fee = formatCad(feeCents, fr ? "fr-CA" : "en-CA");
  return fr ? `, livraison à ${d.address.city} incluse (${fee})` : `, including delivery to ${d.address.city} (${fee})`;
}

/** Opens the Stripe Checkout Session for a pending order, or cancels the order if Stripe refuses. */
async function openCheckoutSession(stripe: Stripe, o: Omit<PreparedOrder, "request"> & {
  /** Paying an approved request: the order outlives an abandoned or failed session. */
  request?: boolean;
}): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  const db = createSupabaseAdminClient();
  const base = siteUrl();
  const goods = o.totalCents - o.tax.taxCents;
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      locale: o.fr ? "fr-CA" : "en",
      customer_email: o.customerEmail ?? undefined,
      client_reference_id: o.orderId,
      expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
      line_items: [{
        // One line for the goods at their total, so Stripe's total always equals the order's.
        quantity: 1,
        price_data: { currency: "cad", unit_amount: goods, product_data: { name: o.quantity > 1 ? `${o.name} × ${o.quantity}` : o.name, description: o.description } },
      }, ...(o.tax.taxCents > 0 ? [{
        quantity: 1,
        price_data: { currency: "cad", unit_amount: o.tax.taxCents, product_data: { name: o.tax.label ?? (o.fr ? "Taxes" : "Sales tax") } },
      }] : [])],
      customer_creation: "always",
      ...(o.submitMessage ? { custom_text: { submit: { message: o.submitMessage } } } : {}),
      payment_intent_data: {
        ...(o.saveCard ? { setup_future_usage: "off_session" as const } : {}),
        transfer_group: o.orderNumber,
        description: `Order ${o.orderNumber}`,
        metadata: { order_id: o.orderId, order_number: o.orderNumber },
      },
      metadata: { order_id: o.orderId, order_number: o.orderNumber, ...(o.request ? { request: "1" } : {}) },
      success_url: `${base}/orders/${o.orderNumber}/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/orders/${o.orderNumber}/cancelled`,
    }, { idempotencyKey: o.request ? `checkout-${o.orderId}-${Math.floor(Date.now() / 60_000)}` : `checkout-${o.orderId}` });
    await db.rpc("attach_checkout_session", { p_order_id: o.orderId, p_session_id: session.id });
    if (!session.url) throw new Error("Stripe returned no checkout URL");
    return { ok: true, url: session.url };
  } catch (e) {
    console.error("checkout session failed", e);
    if (!o.request) await db.rpc("cancel_unpaid_order", { p_order_id: o.orderId, p_reason: "checkout could not start" });
    return { ok: false, error: "failed" };
  }
}

/**
 * Applies a Checkout Session's outcome to its order. Safe to call any number of times, from the
 * webhook or from the success page.
 */
export async function applyCheckoutSession(session: Stripe.Checkout.Session, stripe: Stripe, sandbox: boolean) {
  if (session.metadata?.checkout_group) return applyGroupSession(session, stripe, sandbox, session.metadata.checkout_group);
  const orderId = session.metadata?.order_id ?? session.client_reference_id;
  if (!orderId) return null;
  const db = createSupabaseAdminClient();
  if (session.status === "expired") {
    // An approved request keeps its dates until its own 24-hour window ends.
    if (session.metadata?.request === "1") return "pending";
    await db.rpc("cancel_unpaid_order", { p_order_id: orderId, p_reason: "checkout expired" });
    return "cancelled";
  }
  if (session.payment_status !== "paid") return "pending";
  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (!paymentIntent || session.amount_total == null) return "pending";
  const { data, error } = await db.rpc("confirm_rental_payment", {
    p_order_id: orderId, p_payment_intent: paymentIntent, p_amount_cents: session.amount_total, p_is_sandbox: sandbox,
  });
  if (error) throw new Error(`confirm failed: ${error.message}`);

  // Card and charge for the deposit hold and the vendor transfer later.
  const pi = await stripe.paymentIntents.retrieve(paymentIntent);
  const id = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);
  const { error: detailsError } = await db.rpc("record_payment_details", {
    p_order_id: orderId, p_customer: id(pi.customer), p_payment_method: id(pi.payment_method), p_charge: id(pi.latest_charge),
  });
  if (detailsError) throw new Error(`payment details not saved: ${detailsError.message}`);
  if (data === "confirmed" || data === "already_confirmed") {
    await recordTaxTransaction(stripe, orderId);
    await notifyOrderConfirmed(orderId);
  }
  return data as string;
}

/** Re-reads a session from Stripe (success page) and applies it. */
export async function syncCheckoutSession(sessionId: string) {
  const { stripe, sandbox } = stripeConnect();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  return applyCheckoutSession(session, stripe, sandbox);
}

/** Customer left Stripe without paying: free the dates now instead of waiting for expiry. */
export async function abandonCheckout(orderId: string, sessionId: string | null) {
  if (sessionId) {
    try {
      const { stripe } = stripeConnect();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.status === "open") await stripe.checkout.sessions.expire(sessionId);
      else if (session.status === "complete") return;
    } catch (e) {
      console.error("could not expire checkout session", e);
      return;
    }
  }
  await createSupabaseAdminClient().rpc("cancel_unpaid_order", { p_order_id: orderId, p_reason: "customer left checkout" });
}

/** Opens Stripe Checkout for a request the vendor approved (renter's order page). */
export async function payApprovedRequest(input: {
  customerId: string; customerEmail: string | null; locale: "en-CA" | "fr-CA"; orderNumber: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch {
    return { ok: false, error: "payments_off" };
  }
  const db = createSupabaseAdminClient();
  await db.rpc("expire_booking_requests");
  const { data } = await db.from("orders")
    .select(`id, order_number, status, customer_profile_id, total_charged_cents, tax_cents, is_sandbox, stripe_tax_calculation_id,
      stripe_checkout_session_id, vendor_orders(order_items(price_snapshot, rental_bookings(status)))`)
    .eq("order_number", input.orderNumber).maybeSingle();
  type R = { id: string; order_number: string; status: string; customer_profile_id: string; total_charged_cents: number; tax_cents: number;
    is_sandbox: boolean; stripe_tax_calculation_id: string | null; stripe_checkout_session_id: string | null;
    vendor_orders: { order_items: { price_snapshot: Record<string, unknown>; rental_bookings: { status: string } | null }[] }[] };
  const o = data as unknown as R | null;
  if (!o || o.customer_profile_id !== input.customerId) return { ok: false, error: "listing_unavailable" };
  if (o.status !== "pending_payment") return { ok: false, error: "request_expired" };
  if (o.is_sandbox !== sandbox) return { ok: false, error: "payments_off" };
  const item = o.vendor_orders[0]?.order_items[0];
  if (!item?.rental_bookings || item.price_snapshot.request !== true) return { ok: false, error: "listing_unavailable" };
  if (item.rental_bookings.status !== "pending_payment") return { ok: false, error: "not_approved" };

  // Only one payable session at a time: close an earlier one (or stop if it was already paid).
  if (o.stripe_checkout_session_id) {
    try {
      const prev = await stripe.checkout.sessions.retrieve(o.stripe_checkout_session_id);
      if (prev.status === "complete") {
        await applyCheckoutSession(prev, stripe, sandbox);
        return { ok: true, url: `/orders/${o.order_number}` };
      }
      if (prev.status === "open") await stripe.checkout.sessions.expire(prev.id);
    } catch (e) {
      console.error("could not close the earlier checkout session", e);
      return { ok: false, error: "failed" };
    }
  }

  const snap = item.price_snapshot as { title?: string; vendorName?: string; start?: string; end?: string; depositCents?: number; taxLabel?: string | null };
  const fr = input.locale === "fr-CA";
  const deposit = snap.depositCents ?? 0;
  return openCheckoutSession(stripe, {
    orderId: o.id, orderNumber: o.order_number, totalCents: o.total_charged_cents, fr, customerEmail: input.customerEmail,
    tax: { taxCents: o.tax_cents, label: snap.taxLabel ?? null, calculationId: o.stripe_tax_calculation_id } as TaxResult,
    name: snap.title ?? "Rental", quantity: 1, request: true, saveCard: true,
    description: fr ? `Location du ${snap.start} au ${snap.end} chez ${snap.vendorName}` : `Rental ${snap.start} to ${snap.end} from ${snap.vendorName}`,
    submitMessage: deposit > 0 ? (fr
      ? `Votre carte est enregistrée. Le dépôt remboursable de ${formatCad(deposit, "fr-CA")} sera retenu (pas débité) à la prise en charge, puis libéré au retour.`
      : `Your card is saved. The refundable ${formatCad(deposit, "en-CA")} deposit is held (not charged) at pick-up and released on return.`) : null,
  });
}


// ---------------------------------------------------------------------------
// Cart: several orders (any stores) paid with one Checkout Session.
// ---------------------------------------------------------------------------

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

/** Opens one Stripe Checkout Session for orders already created and grouped. */
export async function openGroupSession(stripe: Stripe, group: string, orders: PreparedOrder[], fr: boolean, customerEmail: string | null):
  Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError }> {
  const db = createSupabaseAdminClient();
  const base = siteUrl();
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      locale: fr ? "fr-CA" : "en",
      customer_email: customerEmail ?? undefined,
      client_reference_id: group,
      expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
      line_items: orders.flatMap((o) => [{
        quantity: 1,
        price_data: { currency: "cad", unit_amount: o.totalCents - o.tax.taxCents,
          product_data: { name: o.quantity > 1 ? `${o.name} × ${o.quantity}` : o.name, description: `${o.description} (${o.orderNumber})` } },
      }, ...(o.tax.taxCents > 0 ? [{
        quantity: 1,
        price_data: { currency: "cad", unit_amount: o.tax.taxCents, product_data: { name: `${o.tax.label ?? (fr ? "Taxes" : "Sales tax")} · ${o.orderNumber}` } },
      }] : [])]),
      customer_creation: "always",
      custom_text: { submit: { message: fr
        ? "Chaque article devient sa propre commande auprès de sa boutique. Les dépôts des locations sont retenus (pas débités) à la prise en charge."
        : "Each item becomes its own order with its store. Rental deposits are held (not charged) at pick-up." } },
      payment_intent_data: {
        ...(orders.some((o) => o.saveCard) ? { setup_future_usage: "off_session" as const } : {}),
        transfer_group: `G-${group.slice(0, 8)}`,
        description: `Orders ${orders.map((o) => o.orderNumber).join(", ")}`.slice(0, 1000),
        metadata: { checkout_group: group },
      },
      metadata: { checkout_group: group },
      success_url: `${base}/cart/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/cart/cancelled?group=${group}`,
    }, { idempotencyKey: `cart-checkout-${group}` });
    for (const o of orders) await db.rpc("attach_checkout_session", { p_order_id: o.orderId, p_session_id: session.id });
    if (!session.url) throw new Error("Stripe returned no checkout URL");
    return { ok: true, url: session.url };
  } catch (e) {
    console.error("cart checkout session failed", e);
    for (const o of orders) await db.rpc("cancel_unpaid_order", { p_order_id: o.orderId, p_reason: "checkout could not start" });
    return { ok: false, error: "failed" };
  }
}

/** Applies a cart session: each order is confirmed with its own amount and reference. */
async function applyGroupSession(session: Stripe.Checkout.Session, stripe: Stripe, sandbox: boolean, group: string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.rpc("checkout_group_orders", { p_group: group });
  const orders = (data ?? []) as { order_id: string; order_number: string; status: string; total_cents: number }[];
  if (orders.length === 0) return null;
  if (session.status === "expired") {
    for (const o of orders) if (o.status === "pending_payment") await db.rpc("cancel_unpaid_order", { p_order_id: o.order_id, p_reason: "checkout expired" });
    return "cancelled";
  }
  if (session.payment_status !== "paid") return "pending";
  const paymentIntent = idOf(session.payment_intent);
  if (!paymentIntent || session.amount_total == null) return "pending";
  const sum = orders.reduce((n, o) => n + o.total_cents, 0);
  if (sum !== session.amount_total) {
    await db.rpc("open_exception_once", { p_source: "payments", p_kind: "cart_amount_mismatch", p_severity: "critical",
      p_title: "Cart payment doesn't match its orders", p_related_type: "checkout_group", p_related_id: group,
      p_action: "Compare the Stripe payment with the orders in this checkout group, then confirm or refund by hand.",
      p_evidence: { payment_intent: paymentIntent, paid_cents: session.amount_total, orders_cents: sum } });
    return "needs_review";
  }
  const pi = await stripe.paymentIntents.retrieve(paymentIntent);
  let last = "confirmed";
  for (const o of orders) {
    const { data: result, error } = await db.rpc("confirm_rental_payment", {
      p_order_id: o.order_id, p_payment_intent: paymentReference(paymentIntent, o.order_number, true), p_amount_cents: o.total_cents, p_is_sandbox: sandbox,
    });
    if (error) throw new Error(`confirm failed for ${o.order_number}: ${error.message}`);
    const { error: detailsError } = await db.rpc("record_payment_details", {
      p_order_id: o.order_id, p_customer: idOf(pi.customer), p_payment_method: idOf(pi.payment_method), p_charge: idOf(pi.latest_charge),
    });
    if (detailsError) throw new Error(`payment details not saved for ${o.order_number}: ${detailsError.message}`);
    if (result === "confirmed" || result === "already_confirmed") {
      await recordTaxTransaction(stripe, o.order_id);
      await notifyOrderConfirmed(o.order_id);
    } else last = String(result);
  }
  return last;
}

/** Customer left the cart's Stripe page: free every item now. */
export async function abandonGroup(group: string, customerId: string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("orders").select("id, status, stripe_checkout_session_id, customer_profile_id").eq("checkout_group", group);
  const rows = (data ?? []) as { id: string; status: string; stripe_checkout_session_id: string | null; customer_profile_id: string }[];
  if (rows.length === 0 || rows.some((r) => r.customer_profile_id !== customerId)) return;
  const sessionId = rows.find((r) => r.stripe_checkout_session_id)?.stripe_checkout_session_id ?? null;
  if (sessionId) {
    try {
      const { stripe } = stripeConnect();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.status === "complete") return;
      if (session.status === "open") await stripe.checkout.sessions.expire(sessionId);
    } catch (e) {
      console.error("could not expire cart session", e);
      return;
    }
  }
  for (const r of rows) if (r.status === "pending_payment") await db.rpc("cancel_unpaid_order", { p_order_id: r.id, p_reason: "customer left checkout" });
}

// ---------------------------------------------------------------------------
// Rental quotes: the store's quoted total, paid through the normal rental path.
// ---------------------------------------------------------------------------

export async function startQuoteCheckout(input: {
  quoteId: string; customerId: string; customerEmail: string | null; termsAccepted: boolean; locale: "en-CA" | "fr-CA";
}): Promise<{ ok: true; url: string } | { ok: false; error: CheckoutError | "quote_unavailable" }> {
  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch {
    return { ok: false, error: "payments_off" };
  }
  const db = createSupabaseAdminClient();
  const { data: rows } = await db.rpc("quote_for_checkout", { p_id: input.quoteId, p_customer: input.customerId });
  const q = ((rows ?? []) as { id: string; share_code: string; quantity: number; start_on: string; end_on: string; subtotal_cents: number;
    deposit_cents: number; answered_by: string; booking_mode: string; title: string }[])[0];
  if (!q) return { ok: false, error: "quote_unavailable" };
  const listing = await getPublicListing(q.share_code);
  if (!listing) return { ok: false, error: "listing_unavailable" };

  const { data: category } = await db.from("categories").select("min_customer_verification_level, is_high_risk").eq("slug", listing.category_slug).single();
  const kinds = await verifiedKindsForCheckout(input.customerId, sandbox);
  const verdict = evaluateCustomerEligibility(
    { registered: true, termsAccepted: input.termsAccepted, verified: new Set(kinds as VerificationKind[]) },
    { offerType: "rent", valueCents: q.deposit_cents,
      categoryMinLevel: (category?.min_customer_verification_level ?? 1) as VerificationLevel, categoryHighRisk: Boolean(category?.is_high_risk) },
  );
  if (verdict.outcome !== "proceed") return { ok: false, error: verdict.requiredLevel >= 3 && verdict.currentLevel === 2 ? "id_required" : "verification_required" };
  if (await checkoutRisk({ customerId: input.customerId, shareCode: q.share_code, offerType: "rent", valueCents: q.deposit_cents }) === "under_review") {
    return { ok: false, error: "under_review" };
  }
  const split = orderSplit(q.subtotal_cents);
  let tax: TaxResult;
  try {
    tax = await calculateRentalTax(stripe, q.share_code, q.subtotal_cents + split.customerFeeCents);
  } catch (e) {
    console.error("tax calculation failed", e);
    return { ok: false, error: "failed" };
  }
  const request = q.booking_mode === "request";
  const { data, error } = await db.rpc("create_rental_order", {
    p_customer: input.customerId, p_share_code: q.share_code, p_start: q.start_on, p_end: q.end_on, p_quantity: q.quantity,
    p_price_snapshot: { kind: "quote", quoteId: q.id, request, title: listing.title, shareCode: listing.share_code, vendorName: listing.vendor_name,
      start: q.start_on, end: q.end_on, quantity: q.quantity, subtotalCents: q.subtotal_cents, depositCents: q.deposit_cents,
      commissionCents: split.commissionCents, customerFeeCents: split.customerFeeCents, taxCents: tax.taxCents, taxLabel: tax.label },
    p_subtotal_cents: q.subtotal_cents, p_deposit_cents: q.deposit_cents, p_commission_cents: split.commissionCents, p_customer_fee_cents: split.customerFeeCents,
    p_is_sandbox: sandbox, p_hold_minutes: HOLD_MINUTES, p_tax_cents: tax.taxCents, p_tax_calculation: tax.calculationId, p_request: request,
  }).single<{ order_id: string; order_number: string; total_cents: number }>();
  if (error || !data) return { ok: false, error: dbError(error?.message ?? "") };
  // On-request listings: the quote is the store's approval.
  if (request) {
    const { data: booking } = await db.from("rental_bookings").select("id, order_items!inner(vendor_orders!inner(order_id))")
      .eq("order_items.vendor_orders.order_id", data.order_id).maybeSingle();
    const { error: approveError } = booking
      ? await db.rpc("respond_booking_request", { p_booking_id: (booking as { id: string }).id, p_actor: q.answered_by, p_approve: true, p_note: "Quote accepted" })
      : { error: { message: "booking not found" } };
    if (approveError) {
      await db.rpc("cancel_unpaid_order", { p_order_id: data.order_id, p_reason: "quote could not be approved" });
      return { ok: false, error: "failed" };
    }
  }
  await db.rpc("mark_quote_ordered", { p_id: q.id, p_order: data.order_id });
  const fr = input.locale === "fr-CA";
  return openCheckoutSession(stripe, {
    orderId: data.order_id, orderNumber: data.order_number, totalCents: data.total_cents, tax, fr, customerEmail: input.customerEmail,
    name: listing.title, quantity: q.quantity, saveCard: true, request,
    description: fr ? `Location (soumission) du ${q.start_on} au ${q.end_on} chez ${listing.vendor_name}` : `Rental (quote) ${q.start_on} to ${q.end_on} from ${listing.vendor_name}`,
    submitMessage: q.deposit_cents > 0 ? (fr
      ? `Votre carte est enregistrée. Le dépôt remboursable de ${formatCad(q.deposit_cents, "fr-CA")} sera retenu (pas débité) à la prise en charge.`
      : `Your card is saved. The refundable ${formatCad(q.deposit_cents, "en-CA")} deposit is held (not charged) at pick-up.`) : null,
  });
}

/** Commission for this listing: its store plan's rate, else its category's, else 10% (0071). */
async function commissionBps(shareCode: string): Promise<number> {
  const { data, error } = await createSupabaseAdminClient().rpc("commission_bps_for", { p_share_code: shareCode });
  return !error && typeof data === "number" && data >= 0 && data <= 3000 ? data : COMMISSION_BPS;
}
