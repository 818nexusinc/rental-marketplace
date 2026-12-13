import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const TRIGGERS = ["order_confirmed", "booking_request_received", "sale_return_requested"] as const;
export type AutomationTrigger = (typeof TRIGGERS)[number];
export const isTrigger = (v: unknown): v is AutomationTrigger => typeof v === "string" && (TRIGGERS as readonly string[]).includes(v);

export interface Automation { id: string; trigger_event: AutomationTrigger; only_kind: "rental" | "sale" | null; message: string; enabled: boolean; version: number; updated_at: string }

export async function storeAutomations(orgId: string): Promise<(Automation & { runs: number })[]> {
  const db = await createSupabaseServerClient();
  const { data } = await db.from("store_automations").select("id, trigger_event, only_kind, message, enabled, version, updated_at, store_automation_runs(count)")
    .eq("organization_id", orgId).order("updated_at", { ascending: false });
  type R = Automation & { store_automation_runs: { count: number }[] };
  return ((data ?? []) as unknown as R[]).map((r) => ({ ...r, runs: r.store_automation_runs?.[0]?.count ?? 0 }));
}

export async function saveAutomation(orgId: string, input: { id: string | null; trigger: AutomationTrigger; onlyKind: "rental" | "sale" | null; message: string; enabled: boolean }): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("save_store_automation", {
    p_org: orgId, p_id: input.id, p_trigger: input.trigger, p_only_kind: input.onlyKind, p_message: input.message, p_enabled: input.enabled,
  });
  return error ? (["not_allowed", "invalid_message", "too_many", "not_found"].find((k) => error.message.includes(k)) ?? "failed") : null;
}

export async function deleteAutomation(id: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("delete_store_automation", { p_id: id });
  return error ? "failed" : null;
}

/** Called after order events (server side). Never throws: automations must not block orders. */
export async function runAutomations(orderId: string, trigger: AutomationTrigger): Promise<void> {
  try {
    const { error } = await createSupabaseAdminClient().rpc("run_store_automations", { p_order_id: orderId, p_trigger: trigger });
    if (error) console.error("store automations failed", error.message);
  } catch (e) {
    console.error("store automations failed", e);
  }
}
