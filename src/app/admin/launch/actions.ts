"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { clearUploadedFiles } from "@/modules/admin/reset";

/** Clears everything people and stores created, then their uploaded files. Super admins only. */
export async function clearAllDataAction(form: FormData) {
  const { user, roles } = await requireStaff("/admin/launch");
  if (!hasAny(roles, ["super_admin"])) redirect("/admin/launch?notice=not_authorized");
  if (String(form.get("confirm") ?? "") !== "CLEAR ALL DATA") redirect("/admin/launch?notice=confirm_text");
  if (form.get("understand") !== "on") redirect("/admin/launch?notice=confirm_box");
  const { data, error } = await createSupabaseAdminClient().rpc("reset_marketplace_data", { p_staff: user.id, p_confirm: "CLEAR ALL DATA" });
  if (error) {
    const known = ["live_payments_exist", "not_authorized", "confirm_text"].find((k) => error.message.includes(k));
    console.error("data reset failed", error);
    redirect(`/admin/launch?notice=${known ?? "failed"}`);
  }
  const files = await clearUploadedFiles().catch(() => ({} as Record<string, number>));
  const total = Object.values(files).reduce((a, b) => a + b, 0);
  for (const tag of ["listings", "content", "sitemap", "item-requests"]) updateTag(tag);
  const r = data as { accounts_deleted?: number; listings?: number; stores?: number; orders?: number };
  redirect(`/admin/launch?notice=done&accounts=${r.accounts_deleted ?? 0}&stores=${r.stores ?? 0}&listings=${r.listings ?? 0}&orders=${r.orders ?? 0}&files=${total}`);
}
