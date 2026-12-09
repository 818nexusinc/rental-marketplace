import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { geocode, geocodingEnabled } from "@/modules/geo/geocode";
import type { DeliveryAddress } from "./delivery-schema";

export interface DeliveryTerms { offersDelivery: boolean; feeCents: number; perKmCents: number | null; radiusKm: number | null; cities: string[]; storeCity: string }

/** What the listing's store offers (public). Null when the store doesn't deliver. */
export async function deliveryTerms(shareCode: string): Promise<DeliveryTerms | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("listing_delivery_terms", { p_share_code: shareCode });
  const r = ((data ?? []) as { offers_delivery: boolean; fee_cents: number | null; per_km_cents: number | null; radius_km: number | null; cities: string[]; store_city: string }[])[0];
  if (!r?.offers_delivery || r.fee_cents == null) return null;
  return { offersDelivery: true, feeCents: r.fee_cents, perKmCents: r.per_km_cents, radiusKm: r.radius_km == null ? null : Number(r.radius_km), cities: r.cities ?? [], storeCity: r.store_city };
}

export type DeliveryQuote =
  | { ok: true; feeCents: number; distanceKm: number | null; point: { lat: number; lng: number } | null }
  | { ok: false; error: "no_delivery" | "outside_delivery_area" };

/**
 * Prices delivery of a listing to an address. With geocoding on, the address is placed on the
 * map and the store's radius applies; otherwise the town must be on the store's list.
 */
export async function quoteDelivery(shareCode: string, a: DeliveryAddress): Promise<DeliveryQuote> {
  let point: { lat: number; lng: number } | null = null;
  if (geocodingEnabled()) {
    try {
      const g = await geocode(`${a.line1}, ${a.city}, ${a.province} ${a.postalCode}`);
      if (g) point = { lat: g.lat, lng: g.lng };
    } catch (e) {
      console.error("delivery geocoding failed; falling back to the town list", e);
    }
  }
  const { data, error } = await createSupabaseAdminClient().rpc("delivery_quote", {
    p_share_code: shareCode, p_city: a.city, p_lat: point?.lat ?? null, p_lng: point?.lng ?? null,
  });
  if (error) throw new Error(`delivery_quote: ${error.message}`);
  const q = ((data ?? []) as { available: boolean; fee_cents: number; distance_km: number | null; reason: string | null }[])[0];
  if (!q?.available) return { ok: false, error: q?.reason === "no_delivery" ? "no_delivery" : "outside_delivery_area" };
  return { ok: true, feeCents: q.fee_cents, distanceKm: q.distance_km, point };
}

/** Makes a just-created unpaid order a delivery order (adds the fee to its line and total). */
export async function attachDelivery(orderId: string, a: DeliveryAddress, q: Extract<DeliveryQuote, { ok: true }>): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("attach_delivery", {
    p_order_id: orderId,
    p_address: { line1: a.line1, line2: a.line2, city: a.city, province: a.province, postal_code: a.postalCode },
    p_fee_cents: q.feeCents, p_lat: q.point?.lat ?? null, p_lng: q.point?.lng ?? null,
  });
  return error ? error.message : null;
}

export interface OrderDeliveryAddress { line1: string; line2: string | null; city: string; province: string; postal_code: string; fee_cents: number }

/** The delivery address of an order, for its customer, its store or staff (checked in the database). */
export async function orderDeliveryAddress(orderId: string): Promise<OrderDeliveryAddress | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("order_delivery_address", { p_order_id: orderId });
  return ((data ?? []) as OrderDeliveryAddress[])[0] ?? null;
}

/** Saves a store's delivery terms (owner or manager; checked in the database). */
export async function saveDeliveryTerms(orgId: string, t: { offers: boolean; feeCents: number | null; perKmCents: number | null; radiusKm: number | null; cities: string[] }) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_store_delivery", {
    p_org: orgId, p_offers: t.offers, p_fee_cents: t.feeCents, p_per_km_cents: t.perKmCents, p_radius_km: t.radiusKm, p_cities: t.cities,
  });
  return error ? error.message : null;
}
