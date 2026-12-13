"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const back = (n: string): never => redirect(`/admin/plans?notice=${n}`);
const bps = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); if (!s) return null; const n = Math.round(Number(s) * 100); return Number.isFinite(n) && n >= 0 && n <= 3000 ? n : NaN; };
const fail = (code?: string) => back(code === "42501" ? "not_allowed" : "failed");

export async function savePlanAction(f: FormData) {
  await requireStaff("/admin/plans");
  const rate = bps(f.get("rate"));
  if (Number.isNaN(rate)) back("bad_rate");
  const price = Math.round(Number(f.get("price") ?? 0) * 100);
  const max = String(f.get("max") ?? "").trim();
  const { error } = await (await createSupabaseServerClient()).rpc("save_store_plan", {
    p_id: String(f.get("id") ?? "") || null, p_name_en: String(f.get("nameEn") ?? "").trim(), p_name_fr: String(f.get("nameFr") ?? "").trim(),
    p_price: Number.isFinite(price) && price >= 0 ? price : 0, p_bps: rate, p_max: max ? Math.max(1, Math.trunc(Number(max))) : null,
    p_desc_en: String(f.get("descEn") ?? ""), p_desc_fr: String(f.get("descFr") ?? ""), p_active: f.get("active") === "on",
  });
  if (error) fail(error.code);
  back("saved");
}

export async function setStorePlanAction(f: FormData) {
  await requireStaff("/admin/plans");
  const { error } = await (await createSupabaseServerClient()).rpc("set_store_plan", { p_org: String(f.get("org") ?? ""), p_plan: String(f.get("plan") ?? "") || null });
  if (error) fail(error.code);
  back("saved");
}

export async function categoryCommissionAction(f: FormData) {
  await requireStaff("/admin/plans");
  const rate = bps(f.get("rate"));
  if (rate === null || Number.isNaN(rate)) back("bad_rate");
  const { error } = await (await createSupabaseServerClient()).rpc("set_category_commission", { p_category: String(f.get("slug") ?? ""), p_bps: rate });
  if (error) fail(error.code);
  back("saved");
}

export async function saveQuestionAction(f: FormData) {
  await requireStaff("/admin/plans");
  const kind = String(f.get("kind") ?? "text");
  const options = String(f.get("options") ?? "").split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  if (kind === "select" && options.length < 2) back("options_required");
  const { error } = await (await createSupabaseServerClient()).rpc("save_signup_question", {
    p_id: String(f.get("id") ?? "") || null, p_label_en: String(f.get("labelEn") ?? "").trim(), p_label_fr: String(f.get("labelFr") ?? "").trim(),
    p_kind: ["text", "select", "checkbox"].includes(kind) ? kind : "text", p_options: options, p_required: f.get("required") === "on", p_active: f.get("active") === "on",
  });
  if (error) fail(error.code);
  back("saved");
}
