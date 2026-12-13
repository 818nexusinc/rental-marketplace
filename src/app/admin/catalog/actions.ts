"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const back = (n: string): never => { revalidatePath("/admin/catalog"); redirect(`/admin/catalog?notice=${n}`); };
const s = (f: FormData, k: string, n: number) => String(f.get(k) ?? "").trim().slice(0, n);

export async function saveCatalogProductAction(form: FormData) {
  await requireStaff("/admin/catalog");
  const dollars = s(form, "daily", 12).replace(/[$,]/g, "");
  const cents = dollars ? Math.round(Number(dollars) * 100) : null;
  if (cents != null && !(cents >= 0)) back("invalid");
  const req = s(form, "requestId", 40);
  const { error } = await (await createSupabaseServerClient()).rpc("save_catalog_product", {
    p_id: /^[0-9a-f-]{36}$/.test(s(form, "id", 40)) ? s(form, "id", 40) : null, p_category: s(form, "category", 60), p_title: s(form, "title", 120),
    p_brand: s(form, "brand", 60), p_model: s(form, "model", 60), p_description: s(form, "description", 4000), p_suggested_daily_cents: cents,
    p_active: form.get("active") !== "off", p_request: /^[0-9a-f-]{36}$/.test(req) ? req : null,
  });
  back(error ? (error.code === "42501" ? "not_allowed" : "invalid") : "saved");
}

export async function declineRequestAction(form: FormData) {
  await requireStaff("/admin/catalog");
  const { error } = await (await createSupabaseServerClient()).rpc("decline_catalog_request", { p_request: s(form, "requestId", 40), p_note: s(form, "note", 500) });
  back(error ? "not_allowed" : "declined");
}

export async function filterAction(form: FormData) {
  await requireStaff("/admin/catalog");
  const options = s(form, "options", 1000).split(",").map((o) => o.trim()).filter(Boolean).slice(0, 20);
  const { error } = await (await createSupabaseServerClient()).rpc("save_category_filter", {
    p_category: s(form, "category", 60), p_key: s(form, "key", 31).toLowerCase(), p_label_en: s(form, "labelEn", 40), p_label_fr: s(form, "labelFr", 40),
    p_options: options, p_delete: form.get("delete") === "1",
  });
  back(error ? (error.code === "42501" ? "not_allowed" : "invalid") : "filter_saved");
}
