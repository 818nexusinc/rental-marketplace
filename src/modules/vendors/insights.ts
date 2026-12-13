import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface InsightMonth { month: string; rental_cents: number; sale_cents: number; orders: number; refunded_cents: number; commission_cents: number }
export interface InsightItem { id: string; title: string; share_code: string; quantity_on_hand: number; revenue_cents: number; orders: number; rented_days: number; offline_days: number; visits: number }
export interface Insights {
  from: string; months: InsightMonth[]; items: InsightItem[];
  totals: { orders: number; customers: number; repeat_customers: number; gross_cents: number; refunded_cents: number; commission_cents: number;
    giveaways: number; offline_bookings: number; offline_cents: number; days_in_period: number };
}

/** Owners, managers and finance only (checked in the database); null for other roles. */
export async function storeInsights(orgId: string, months = 12): Promise<Insights | null> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("store_insights", { p_org: orgId, p_months: months });
  if (error) { if (error.message.includes("not_allowed")) return null; throw new Error(error.message); }
  return data as Insights;
}

/** Share of available unit-days that were booked (online or offline), 0-100. */
export function utilisation(item: Pick<InsightItem, "quantity_on_hand" | "rented_days" | "offline_days">, daysInPeriod: number): number {
  const capacity = item.quantity_on_hand * daysInPeriod;
  if (capacity <= 0) return 0;
  return Math.min(100, Math.round(((item.rented_days + item.offline_days) / capacity) * 100));
}
