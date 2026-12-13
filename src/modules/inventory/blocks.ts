import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type BlockKind = "offline_booking" | "maintenance" | "own_use";
export const BLOCK_KINDS: BlockKind[] = ["offline_booking", "maintenance", "own_use"];
export const isBlockKind = (v: unknown): v is BlockKind => typeof v === "string" && (BLOCK_KINDS as string[]).includes(v);

export interface CalendarEntry {
  product_id: string; title: string; share_code: string; on_hand: number; kind: BlockKind | "booking";
  starts_on: string; ends_on: string; quantity: number; label: string | null; block_id: string | null; order_number: string | null;
}

export async function storeCalendar(orgId: string, from: string, days = 42): Promise<CalendarEntry[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("store_calendar", { p_org: orgId, p_from: from, p_days: days });
  if (error) throw new Error(error.message);
  return (data ?? []) as CalendarEntry[];
}

export interface RentableListing { id: string; title: string; on_hand: number }
export async function storeRentableListings(orgId: string): Promise<RentableListing[]> {
  const { data } = await (await createSupabaseServerClient()).from("products")
    .select("id, title, status, inventory_pools(quantity_on_hand)").eq("organization_id", orgId).in("status", ["published", "paused", "draft"]).order("title");
  type Row = { id: string; title: string; inventory_pools: { quantity_on_hand: number }[] | { quantity_on_hand: number } | null };
  return ((data ?? []) as unknown as Row[]).map((r) => {
    const pool = Array.isArray(r.inventory_pools) ? r.inventory_pools[0] : r.inventory_pools;
    return { id: r.id, title: r.title, on_hand: pool?.quantity_on_hand ?? 0 };
  }).filter((r) => r.on_hand > 0);
}

const known = (m: string) => ["not_allowed", "invalid_dates", "in_the_past", "too_long", "invalid_quantity", "insufficient_inventory", "not_found"]
  .find((k) => m.includes(k)) ?? "failed";

export async function blockDates(input: { productId: string; from: string; to: string; quantity: number; kind: BlockKind; customerName?: string; amountCents?: number | null; note?: string }): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("block_listing_dates", {
    p_product: input.productId, p_starts_on: input.from, p_ends_on: input.to, p_quantity: input.quantity, p_kind: input.kind,
    p_customer_name: input.customerName || null, p_amount_cents: input.amountCents ?? null, p_note: input.note || null,
  });
  return error ? known(error.message) : null;
}

export async function cancelBlock(id: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("cancel_listing_block", { p_block: id });
  return error ? known(error.message) : null;
}

/** Days [from, from+n) as YYYY-MM-DD. */
export function dayList(from: string, n: number): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  for (let i = 0; i < n; i++) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}

/** Units in use per listing per day, from calendar entries (bookings and blocks). */
export function usageByDay(entries: CalendarEntry[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const e of entries) {
    const m = out.get(e.product_id) ?? new Map<string, number>();
    for (const d of dayList(e.starts_on, Math.round((Date.parse(e.ends_on) - Date.parse(e.starts_on)) / 864e5) + 1)) m.set(d, (m.get(d) ?? 0) + e.quantity);
    out.set(e.product_id, m);
  }
  return out;
}
