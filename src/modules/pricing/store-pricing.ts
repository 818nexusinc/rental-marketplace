import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface StorePricing {
  skipClosedDays: boolean;
  closedWeekdays: number[];
  bulkDiscounts: { minQty: number; percent: number }[];
  lateCancelHours: number;
  closedDates: { date: string; reason: string | null }[];
  rules: { id: string; name: string; starts: string; ends: string; percent: number; category: string | null }[];
}

export async function getStorePricing(organizationId: string): Promise<StorePricing> {
  const db = await createSupabaseServerClient();
  const [org, dates, rules] = await Promise.all([
    db.from("organizations").select("skip_closed_days, closed_weekdays, bulk_discounts, late_cancel_hours").eq("id", organizationId).single(),
    db.from("store_closed_dates").select("closed_on, reason").eq("organization_id", organizationId).gte("closed_on", new Date().toISOString().slice(0, 10)).order("closed_on").limit(100),
    db.from("store_price_rules").select("id, name, starts_on, ends_on, percent, category_slug").eq("organization_id", organizationId).order("starts_on").limit(100),
  ]);
  const o = org.data as { skip_closed_days: boolean; closed_weekdays: number[]; bulk_discounts: { min_qty: number; percent: number }[]; late_cancel_hours: number } | null;
  return {
    skipClosedDays: Boolean(o?.skip_closed_days),
    closedWeekdays: o?.closed_weekdays ?? [],
    bulkDiscounts: (o?.bulk_discounts ?? []).map((t) => ({ minQty: t.min_qty, percent: t.percent })),
    lateCancelHours: o?.late_cancel_hours ?? 48,
    closedDates: (dates.data ?? []).map((d) => ({ date: d.closed_on as string, reason: d.reason as string | null })),
    rules: (rules.data ?? []).map((r) => ({ id: r.id as string, name: r.name as string, starts: r.starts_on as string, ends: r.ends_on as string, percent: r.percent as number, category: r.category_slug as string | null })),
  };
}

/** Reads up to `n` tier rows ("<prefix>Qty0", "<prefix>Pct0", ...) from a form into [{key, percent}]. */
export function tiersFromForm(form: FormData, prefix: string, key: "min_qty" | "min_days", n = 3): Record<string, number>[] {
  const out: Record<string, number>[] = [];
  for (let i = 0; i < n; i++) {
    const min = Number(form.get(`${prefix}Min${i}`));
    const pct = Number(form.get(`${prefix}Pct${i}`));
    if (Number.isInteger(min) && min >= 2 && min <= 365 && Number.isFinite(pct) && pct > 0 && pct <= 50) out.push({ [key]: min, percent: Math.round(pct) });
  }
  return out;
}

export async function rpc(name: string, args: Record<string, unknown>): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc(name, args);
  if (!error) return null;
  if (error.code === "42501" || error.message.includes("not_authorized")) return "not_allowed";
  if (error.code === "23514" || error.message.includes("check")) return "invalid";
  if (error.message.includes("date_in_past")) return "date_in_past";
  console.error(name, error.message);
  return "failed";
}
