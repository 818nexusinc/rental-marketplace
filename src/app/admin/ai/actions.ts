"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";

export async function configureAgentAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/ai");
  if (!hasAny(roles, ["admin", "super_admin"])) redirect("/admin/ai?notice=not_authorized");
  const key = String(form.get("key") ?? "");
  const autonomy = Number(form.get("autonomy"));
  const limit = Number(form.get("limit"));
  const { error } = await createSupabaseAdminClient().rpc("set_ai_agent", {
    p_staff: user.id, p_key: key, p_enabled: form.get("enabled") === "on", p_autonomy: Number.isInteger(autonomy) ? autonomy : 1, p_daily_limit: Number.isInteger(limit) ? limit : 50,
  });
  revalidatePath("/admin/ai");
  redirect(`/admin/ai?notice=${error ? (["not_built", "autonomy_too_high", "not_authorized"].find((k) => error.message.includes(k)) ?? "failed") : "saved"}`);
}
