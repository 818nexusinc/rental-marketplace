import "server-only";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { modeFromEnv } from "@/modules/integrations/registry";

/** General tangible goods; rentals of goods take the same GST/HST rate in Canada. */
export const RENTAL_TAX_CODE = "txcd_99999999";

export interface TaxResult {
  taxCents: number;
  calculationId: string | null;
  /** e.g. "HST 15%"; null when no tax applies. */
  label: string | null;
}

/** Founder decision 2026-12-09: the platform charges GST/HST on every order (STRIPE_TAX_MODE). */
export function taxEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return modeFromEnv(env.STRIPE_TAX_MODE) !== "disabled";
}

/** Pick-up location of a listing: the rental is made available there, so its province sets the rate. */
async function pickupAddress(shareCode: string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("products")
    .select("inventory_pools(fulfilment_locations(addresses(line1, city, province, postal_code)))")
    .eq("share_code", shareCode).maybeSingle();
  type R = { inventory_pools: { fulfilment_locations: { addresses: { line1: string; city: string; province: string; postal_code: string } | null } | null }[] };
  return (data as unknown as R | null)?.inventory_pools[0]?.fulfilment_locations?.addresses ?? null;
}

export async function calculateRentalTax(stripe: Stripe, shareCode: string, amountCents: number): Promise<TaxResult> {
  if (!taxEnabled() || amountCents <= 0) return { taxCents: 0, calculationId: null, label: null };
  const address = await pickupAddress(shareCode);
  if (!address) throw new Error("listing has no pick-up address for tax");
  const calc = await stripe.tax.calculations.create({
    currency: "cad",
    line_items: [{ amount: amountCents, reference: `rental-${shareCode}`, tax_code: RENTAL_TAX_CODE, tax_behavior: "exclusive" }],
    customer_details: {
      address: { line1: address.line1, city: address.city, state: address.province, postal_code: address.postal_code, country: "CA" },
      address_source: "shipping",
    },
    expand: ["tax_breakdown"],
  });
  const rates = (calc.tax_breakdown ?? []).filter((b) => b.amount > 0).map((b) => `${(b.tax_rate_details.tax_type ?? "tax").toUpperCase()} ${Number(b.tax_rate_details.percentage_decimal)}%`);
  return { taxCents: calc.tax_amount_exclusive, calculationId: calc.id ?? null, label: rates.length ? rates.join(" + ") : null };
}

/** After payment: turn the calculation into a Stripe Tax transaction for filing reports. */
export async function recordTaxTransaction(stripe: Stripe, orderId: string) {
  const db = createSupabaseAdminClient();
  const { data: o } = await db.from("orders").select("order_number, stripe_tax_calculation_id, stripe_tax_transaction_id").eq("id", orderId).single();
  if (!o?.stripe_tax_calculation_id || o.stripe_tax_transaction_id) return;
  const txn = await stripe.tax.transactions.createFromCalculation(
    { calculation: o.stripe_tax_calculation_id as string, reference: o.order_number as string },
    { idempotencyKey: `tax-txn-${orderId}` },
  );
  await db.rpc("record_tax_transaction", { p_order_id: orderId, p_tax_transaction: txn.id });
}

/** After a refund: reverse the matching part of the tax transaction. */
export async function reverseTax(stripe: Stripe, orderId: string, refundRef: string, amountCents: number, full: boolean) {
  const db = createSupabaseAdminClient();
  const { data: o } = await db.from("orders").select("stripe_tax_transaction_id").eq("id", orderId).single();
  if (!o?.stripe_tax_transaction_id) return;
  await stripe.tax.transactions.createReversal(
    full
      ? { mode: "full", original_transaction: o.stripe_tax_transaction_id as string, reference: refundRef }
      : { mode: "partial", original_transaction: o.stripe_tax_transaction_id as string, reference: refundRef, flat_amount: -amountCents },
    { idempotencyKey: `tax-reversal-${refundRef}` },
  );
}
