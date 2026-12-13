import "server-only";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { priceRange, type PriceRange } from "./price-hint";

export async function nearbyPriceRange(category: string, mode: "sell" | "rent"): Promise<PriceRange | null> {
  const column = mode === "rent" ? "daily_rate_cents" : "sale_price_cents";
  const { data } = await createSupabasePublicClient().from("public_listings").select(column)
    .eq("category_slug", category).gt(column, 0).limit(200);
  return priceRange(((data ?? []) as unknown as Record<string, number | null>[]).map((r) => Number(r[column])));
}
