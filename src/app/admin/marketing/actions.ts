"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function decideFeaturedAction(f: FormData) {
  await requireStaff("/admin/marketing");
  const { error } = await (await createSupabaseServerClient()).rpc("decide_featured", { p_id: String(f.get("id") ?? ""), p_approve: f.get("approve") === "1",
    p_cpc: Math.round(Number(f.get("cpc") || 0) * 100), p_note: String(f.get("note") ?? "").slice(0, 300) });
  updateTag("featured");
  redirect(`/admin/marketing?notice=${error ? "not_allowed" : "saved"}`);
}

export async function emailOverrideAction(f: FormData) {
  await requireStaff("/admin/marketing");
  const v = (k: string, n: number) => String(f.get(k) ?? "").slice(0, n);
  const { error } = await (await createSupabaseServerClient()).rpc("save_email_override", { p_template: v("template", 60), p_subject_en: v("subjectEn", 120),
    p_subject_fr: v("subjectFr", 120), p_intro_en: v("introEn", 600), p_intro_fr: v("introFr", 600) });
  updateTag("email-overrides");
  redirect(`/admin/marketing?notice=${error ? "not_allowed" : "saved"}`);
}
