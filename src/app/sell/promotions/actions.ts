"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

async function myStore(f: FormData) {
  const user = await requireUser("/sell/promotions");
  const orgId = String(f.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/promotions?store=${orgId}&notice=not_allowed`);
  return store;
}
const back = (org: string, n: string): never => { revalidatePath("/sell/promotions"); redirect(`/sell/promotions?store=${org}&notice=${n}`); };
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

export async function promoAction(f: FormData) {
  const store = await myStore(f);
  const db = await createSupabaseServerClient();
  const id = String(f.get("id") ?? "");
  if (/^[0-9a-f-]{36}$/.test(id)) {
    const { error } = await db.rpc("save_promo_code", { p_org: store.id, p_id: id, p_code: "XXX", p_percent: null, p_amount: null, p_applies: "both", p_min: 0,
      p_starts: null, p_ends: null, p_max_uses: null, p_once: true, p_active: f.get("active") === "1" });
    back(store.id, error ? "failed" : "saved");
  }
  const code = String(f.get("code") ?? "").trim().toUpperCase();
  const kind = f.get("kind") === "amount" ? "amount" : "percent";
  const value = Number(f.get("value"));
  const min = Math.round(Number(f.get("min") || 0) * 100);
  const maxUses = String(f.get("maxUses") ?? "").trim() ? Math.trunc(Number(f.get("maxUses"))) : null;
  if (!/^[A-Z0-9]{3,20}$/.test(code) || !(value > 0) || (kind === "percent" && value > 50) || !(min >= 0)) back(store.id, "invalid");
  const { error } = await db.rpc("save_promo_code", {
    p_org: store.id, p_id: null, p_code: code, p_percent: kind === "percent" ? Math.round(value) : null, p_amount: kind === "amount" ? Math.round(value * 100) : null,
    p_applies: ["rent", "sale", "both"].includes(String(f.get("applies"))) ? String(f.get("applies")) : "both", p_min: min,
    p_starts: date(f.get("starts")), p_ends: date(f.get("ends")), p_max_uses: maxUses, p_once: f.get("once") === "on", p_active: true,
  });
  back(store.id, error ? (error.code === "23505" ? "code_taken" : "invalid") : "saved");
}

export async function featureAction(f: FormData) {
  const store = await myStore(f);
  const product = String(f.get("product") ?? "");
  const starts = date(f.get("starts"));
  const ends = date(f.get("ends"));
  if (!/^[0-9a-f-]{36}$/.test(product) || !starts || !ends) back(store.id, "invalid");
  const { error } = await (await createSupabaseServerClient()).rpc("request_featured", { p_product: product, p_starts: starts, p_ends: ends, p_budget: Math.round(Number(f.get("budget") || 0) * 100) });
  back(store.id, error ? "invalid" : "requested");
}
