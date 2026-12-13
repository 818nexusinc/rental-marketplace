import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ACTIVATION_DEPENDENCIES, modeFromEnv } from "@/modules/integrations/registry";

export interface PackagingProfile { id: string; name: string; length_cm: number; width_cm: number; height_cm: number; empty_weight_kg: number }
export interface ReadinessRow { product_id: string; title: string; can_ship: boolean; missing: string[] }

/** Shipping can only start once a provider adapter exists and FREIGHTCOM_MODE is set. */
export function shippingStatus(env: Record<string, string | undefined> = process.env): { on: false; needs: string } | { on: true } {
  // No adapter is built yet: even with a mode set, nothing ships until the Freightcom adapter lands.
  void modeFromEnv(env.FREIGHTCOM_MODE);
  return { on: false, needs: ACTIVATION_DEPENDENCIES.freightcom };
}

export async function packagingProfiles(orgId: string): Promise<PackagingProfile[]> {
  const { data } = await (await createSupabaseServerClient()).from("packaging_profiles").select("id, name, length_cm, width_cm, height_cm, empty_weight_kg").eq("organization_id", orgId).order("name");
  return (data ?? []) as PackagingProfile[];
}

export async function shippingReadiness(orgId: string): Promise<ReadinessRow[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("store_shipping_readiness", { p_org: orgId });
  if (error) throw new Error(error.message);
  return (data ?? []) as ReadinessRow[];
}

export async function itemShipping(orgId: string): Promise<Map<string, { can_ship: boolean; packaging_profile_id: string | null; item_weight_kg: number | null; fragile: boolean }>> {
  const { data } = await (await createSupabaseServerClient()).from("product_shipping").select("product_id, can_ship, packaging_profile_id, item_weight_kg, fragile").eq("organization_id", orgId);
  return new Map(((data ?? []) as { product_id: string; can_ship: boolean; packaging_profile_id: string | null; item_weight_kg: number | null; fragile: boolean }[]).map((r) => [r.product_id, r]));
}

/** Parses a positive measurement (cm or kg) typed with a dot or comma; null if invalid or over the cap. */
export function measure(v: FormDataEntryValue | null, max: number): number | null {
  const n = Number(String(v ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : null;
}
