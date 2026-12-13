"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const back = (n: string): never => redirect(`/admin/approvals?notice=${n}`);

export async function reviewListingAction(f: FormData) {
  await requireStaff("/admin/approvals");
  const { error } = await (await createSupabaseServerClient()).rpc("review_listing", { p_product: String(f.get("id") ?? ""), p_approve: f.get("approve") === "1", p_note: String(f.get("note") ?? "").slice(0, 500) });
  updateTag("listings");
  back(error ? (error.code === "42501" ? "not_allowed" : "failed") : "saved");
}

export async function decideStoreAction(f: FormData) {
  await requireStaff("/admin/approvals");
  const { error } = await (await createSupabaseServerClient()).rpc("decide_store", { p_org: String(f.get("id") ?? ""), p_approve: f.get("approve") === "1", p_note: String(f.get("note") ?? "").slice(0, 500) });
  back(error ? (error.code === "42501" ? "not_allowed" : "failed") : "saved");
}

export async function approvalSettingsAction(f: FormData) {
  await requireStaff("/admin/approvals");
  const db = await createSupabaseServerClient();
  const max = Math.min(Math.max(Math.trunc(Number(f.get("maxStores") ?? 3)), 1), 20);
  for (const [key, value] of [["review_all_listings", f.get("reviewAll") === "on"], ["review_new_stores", f.get("reviewStores") === "on"], ["max_new_stores_per_day", max]] as const) {
    const { error } = await db.rpc("save_platform_setting", { p_key: key, p_value: value });
    if (error) back(error.code === "42501" ? "not_allowed" : "failed");
  }
  back("saved");
}

/** Takes down a "looking for" request that breaks the rules (logged). */
export async function removeRequestAction(f: FormData) {
  await requireStaff("/admin/approvals");
  const { error } = await (await createSupabaseServerClient()).rpc("remove_item_request", { p_id: String(f.get("id") ?? ""), p_reason: String(f.get("reason") ?? "").slice(0, 300) });
  updateTag("item-requests");
  back(error ? (error.code === "42501" ? "not_allowed" : "failed") : "saved");
}
