import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface ClosureRequestRow { id: string; profile_id: string; display_name: string; reason: string | null; status: string; created_at: string; blockers: string[] }

export async function staffClosureRequests(staffId: string): Promise<ClosureRequestRow[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("staff_closure_requests", { p_staff: staffId });
  if (error) throw new Error(error.message);
  return (data ?? []) as ClosureRequestRow[];
}

/**
 * Closes the account in the database (role and blockers checked there), then blocks sign-in in
 * Supabase Auth for good. If the ban fails, the closure still stands and staff see a follow-up.
 */
export async function closeAccount(staffId: string, requestId: string, note: string): Promise<"closed" | "closed_signin_open" | string> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("close_account", { p_staff: staffId, p_request: requestId, p_note: note || null });
  if (error) return ["not_authorized", "blocked", "not_open", "not_found"].find((k) => error.message.includes(k)) ?? "failed";
  const { error: banError } = await db.auth.admin.updateUserById(String(data), { ban_duration: "876000h" });
  if (banError) {
    console.error("closing sign-in failed", banError.message);
    return "closed_signin_open";
  }
  return "closed";
}

export interface RetentionRow { data_kind: string; enabled: boolean; due: number; removed: number }
export interface RetentionPolicy { data_kind: string; keep_days: number; enabled: boolean; description: string; approved_at: string | null }

export async function retentionPreview(): Promise<RetentionRow[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("run_retention", { p_apply: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as RetentionRow[];
}

/** Hourly job step: removes data only for kinds a super admin approved. */
export async function applyRetention(): Promise<Record<string, number>> {
  const { data, error } = await createSupabaseAdminClient().rpc("run_retention", { p_apply: true });
  if (error) throw new Error(`run_retention: ${error.message}`);
  return Object.fromEntries(((data ?? []) as RetentionRow[]).filter((r) => r.enabled).map((r) => [r.data_kind, r.removed]));
}

export async function retentionPolicies(): Promise<RetentionPolicy[]> {
  const { data } = await createSupabaseAdminClient().from("retention_policies").select("data_kind, keep_days, enabled, description, approved_at").order("data_kind");
  return (data ?? []) as RetentionPolicy[];
}

export async function setRetentionPolicy(staffId: string, kind: string, keepDays: number, enabled: boolean): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("set_retention_policy", { p_staff: staffId, p_kind: kind, p_keep_days: keepDays, p_enabled: enabled });
  return error ? (error.message.includes("not_authorized") ? "not_authorized" : "failed") : null;
}
