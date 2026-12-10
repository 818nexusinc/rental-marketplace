"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { dollarsToCents } from "@/modules/booking/quotes";

const COVERAGES = ["commercial_general_liability", "cyber", "errors_omissions", "directors_officers", "property", "crime", "other"];

export async function savePolicyAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/corporate-insurance");
  if (!hasAny(roles, ["insurance_ops", "compliance", "admin", "super_admin"])) redirect("/admin/corporate-insurance?notice=not_authorized");
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const cents = (k: string) => (get(k) ? dollarsToCents(get(k).replace(/,/g, "")) : null);
  if (get("insurer").length < 2 || !get("policy_number") || !COVERAGES.includes(get("coverage")) || !day.test(get("starts_on")) || !day.test(get("ends_on")) || get("ends_on") <= get("starts_on")) {
    redirect("/admin/corporate-insurance?notice=invalid");
  }
  const payload = {
    insurer: get("insurer").slice(0, 120), broker: get("broker").slice(0, 120), policy_number: get("policy_number").slice(0, 80), coverage: get("coverage"),
    description: get("description").slice(0, 1000), limit_per_occurrence_cents: cents("limit"), aggregate_limit_cents: cents("aggregate"), deductible_cents: cents("deductible"),
    starts_on: get("starts_on"), ends_on: get("ends_on"), covers_platform_users: form.get("covers_platform_users") === "on", notes: get("notes").slice(0, 2000),
  };
  const id = get("id");
  const { error } = await createSupabaseAdminClient().rpc("save_corporate_policy", { p_staff: user.id, p_id: /^[0-9a-f-]{36}$/.test(id) ? id : null, p: payload });
  revalidatePath("/admin/corporate-insurance");
  redirect(`/admin/corporate-insurance?notice=${error ? "failed" : "saved"}`);
}
