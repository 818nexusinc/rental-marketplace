import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { addressValidated } from "./geocode-parse";
import { geocode, geocodingEnabled } from "./geocode";

export type StoreLocationStatus = "off" | "located" | "check_address" | "not_found" | "failed";

/**
 * Puts the store's main pick-up address on the map if it isn't yet (Google Geocoding).
 * Best-effort: never throws. Only the location's distance is ever shown publicly.
 */
export async function locateStore(organizationId: string): Promise<StoreLocationStatus> {
  if (!geocodingEnabled()) return "off";
  try {
    const db = createSupabaseAdminClient();
    const { data } = await db.from("fulfilment_locations")
      .select("addresses(id, line1, line2, city, province, postal_code, location, validation_status)")
      .eq("organization_id", organizationId).eq("is_active", true).order("created_at").limit(1).maybeSingle();
    const a = (data as unknown as { addresses: { id: string; line1: string; line2: string | null; city: string; province: string; postal_code: string;
      location: unknown; validation_status: string } | null } | null)?.addresses;
    if (!a) return "failed";
    if (a.location) return a.validation_status === "validated" ? "located" : "check_address";
    // Google found nothing before: don't ask again on every page load.
    if (a.validation_status === "unverifiable") return "not_found";
    const r = await geocode(`${a.line1}, ${a.city}, ${a.province} ${a.postal_code}`);
    if (!r) {
      await db.from("addresses").update({ validation_status: "unverifiable" }).eq("id", a.id);
      return "not_found";
    }
    const ok = addressValidated(r, a.postal_code);
    const { error } = await db.rpc("set_address_location", {
      p_address: a.id, p_lat: r.lat, p_lng: r.lng, p_status: ok ? "validated" : "unverifiable", p_ref: r.placeId,
    });
    if (error) throw new Error(error.message);
    return ok ? "located" : "check_address";
  } catch (e) {
    console.error("store geocoding failed", e);
    return "failed";
  }
}
