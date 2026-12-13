"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function suspendUserAction(f: FormData) {
  await requireStaff("/admin/users");
  const q = String(f.get("q") ?? "");
  const { error } = await (await createSupabaseServerClient()).rpc("suspend_user", {
    p_profile: String(f.get("id") ?? ""), p_suspend: f.get("suspend") === "1", p_reason: String(f.get("reason") ?? "").slice(0, 500),
  });
  redirect(`/admin/users?q=${encodeURIComponent(q)}&notice=${error ? (error.code === "42501" ? "not_allowed" : error.message.includes("not_yourself") ? "not_yourself" : "failed") : "saved"}`);
}

/** Opens a store's read-only support view. The reason is logged and shown to the store. */
export async function openSupportViewAction(f: FormData) {
  await requireStaff("/admin/users");
  const org = String(f.get("org") ?? "");
  const reason = String(f.get("reason") ?? "").trim();
  if (reason.length < 5) redirect(`/admin/users?notice=reason_required`);
  const { error } = await (await createSupabaseServerClient()).rpc("open_support_view", { p_org: org, p_reason: reason.slice(0, 300) });
  if (error) redirect(`/admin/users?notice=${error.code === "42501" ? "not_allowed" : "failed"}`);
  redirect(`/admin/stores/${org}`);
}
