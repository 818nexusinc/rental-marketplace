import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const RETURN_WINDOWS = [0, 7, 14, 30] as const;
export type ReturnWindow = (typeof RETURN_WINDOWS)[number];
export const isReturnWindow = (n: number): n is ReturnWindow => (RETURN_WINDOWS as readonly number[]).includes(n);

export interface SaleReturnStatus {
  return_days: number; return_until: string | null; eligible: boolean; reason: string | null;
  request_id: string | null; request_status: string | null; store_note: string | null; store_policy_note: string | null;
}

export async function saleReturnStatus(orderNumber: string): Promise<SaleReturnStatus | null> {
  const { data } = await (await createSupabaseServerClient()).rpc("sale_return_status", { p_order_number: orderNumber });
  return ((data ?? []) as SaleReturnStatus[])[0] ?? null;
}

const known = (m: string) => ["reason_required", "already_requested", "window_closed", "no_returns", "not_picked_up", "giveaway",
  "not_allowed", "already_answered", "note_required", "invalid_days", "not_found"].find((k) => m.includes(k)) ?? "failed";

export async function requestSaleReturn(orderNumber: string, reason: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("request_sale_return", { p_order_number: orderNumber, p_reason: reason });
  return error ? known(error.message) : null;
}

export async function withdrawSaleReturn(id: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("withdraw_sale_return", { p_request: id });
  return error ? known(error.message) : null;
}

export async function answerSaleReturn(id: string, accept: boolean, note: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("answer_sale_return", { p_request: id, p_accept: accept, p_note: note || null });
  return error ? known(error.message) : null;
}

export async function setReturnPolicy(orgId: string, days: ReturnWindow, note: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("set_sale_return_policy", { p_org: orgId, p_days: days, p_note: note || null });
  return error ? known(error.message) : null;
}

export interface StoreReturnRequest {
  id: string; order_number: string; title: string; buyer_name: string; reason: string; status: string; store_note: string | null; created_at: string; paid_cents: number;
}
export async function storeReturnRequests(orgId: string): Promise<StoreReturnRequest[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("store_return_requests", { p_org: orgId });
  if (error) throw new Error(error.message);
  return (data ?? []) as StoreReturnRequest[];
}

export async function storeReturnPolicy(orgId: string): Promise<{ days: number; note: string }> {
  const { data } = await (await createSupabaseServerClient()).from("organizations").select("sale_return_days, sale_return_note").eq("id", orgId).maybeSingle();
  return { days: (data?.sale_return_days as number | undefined) ?? 0, note: (data?.sale_return_note as string | null) ?? "" };
}
