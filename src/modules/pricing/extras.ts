import "server-only";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { PricingExtras } from "./rental-quote";

/** The store's pricing rules for one listing (migration 0064), ready for the pricing engine. */
export interface ListingPricing extends PricingExtras {
  monthlyRateCents: number | null;
  bufferDays: number;
  lateFeePerDayCents: number;
  lateCancelHours: number;
  bulkDiscounts: { minQty: number; percent: number }[];
}

export const NO_EXTRAS: ListingPricing = {
  monthlyRateCents: null, bufferDays: 0, lateFeePerDayCents: 0, lateCancelHours: 48, bulkDiscounts: [],
  durationDiscounts: [], closedDates: [], skipClosedDays: false, priceRules: [],
};

type Raw = {
  monthly_rate_cents: number | null; duration_discounts: { min_days: number; percent: number }[]; buffer_days: number;
  late_fee_per_day_cents: number; skip_closed_days: boolean; late_cancel_hours: number;
  bulk_discounts: { min_qty: number; percent: number }[]; closed_dates: string[];
  price_rules: { name: string; start: string; end: string; percent: number }[];
};

export async function getListingPricing(shareCode: string): Promise<ListingPricing> {
  const { data, error } = await createSupabasePublicClient().rpc("listing_pricing_extras", { p_share_code: shareCode });
  if (error || !data) return NO_EXTRAS;
  const r = data as Raw;
  return {
    monthlyRateCents: r.monthly_rate_cents,
    bufferDays: r.buffer_days ?? 0,
    lateFeePerDayCents: r.late_fee_per_day_cents ?? 0,
    lateCancelHours: r.late_cancel_hours ?? 48,
    bulkDiscounts: (r.bulk_discounts ?? []).map((t) => ({ minQty: t.min_qty, percent: t.percent })),
    durationDiscounts: (r.duration_discounts ?? []).map((t) => ({ minDays: t.min_days, percent: t.percent })),
    closedDates: r.closed_dates ?? [],
    skipClosedDays: Boolean(r.skip_closed_days),
    priceRules: r.price_rules ?? [],
  };
}
