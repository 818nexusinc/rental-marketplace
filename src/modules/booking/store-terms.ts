import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface Checklists { pickup: string[]; return: string[] }

export async function getStoreChecklists(organizationId: string): Promise<Checklists> {
  const { data } = await (await createSupabaseServerClient()).from("store_checklists").select("stage, items").eq("organization_id", organizationId);
  const by = new Map((data ?? []).map((r) => [r.stage as string, (r.items as string[]) ?? []]));
  return { pickup: by.get("pickup") ?? [], return: by.get("return") ?? [] };
}

export interface StoreAgreementRow { id: string; version: number; title: string; body: string; is_current: boolean; created_at: string; signatures: number }

export async function getStoreAgreements(organizationId: string): Promise<StoreAgreementRow[]> {
  const db = await createSupabaseServerClient();
  const { data } = await db.from("store_agreements").select("id, version, title, body, is_current, created_at, agreement_signatures(count)")
    .eq("organization_id", organizationId).order("version", { ascending: false }).limit(20);
  return (data ?? []).map((r) => ({ ...(r as unknown as StoreAgreementRow), signatures: ((r as { agreement_signatures?: { count: number }[] }).agreement_signatures?.[0]?.count) ?? 0 }));
}

export async function getListingAddonsForEdit(productId: string): Promise<{ name: string; price_cents: number; per_day: boolean; max_quantity: number }[]> {
  const { data } = await (await createSupabaseServerClient()).from("product_addons").select("name, price_cents, per_day, max_quantity")
    .eq("product_id", productId).eq("is_active", true).order("sort");
  return (data ?? []) as { name: string; price_cents: number; per_day: boolean; max_quantity: number }[];
}
