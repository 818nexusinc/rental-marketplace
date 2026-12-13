import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface RentalQuote {
  id: string; status: "requested" | "quoted" | "declined" | "withdrawn" | "expired" | "ordered"; quantity: number; start_on: string; end_on: string;
  business_name: string | null; message: string; quoted_subtotal_cents: number | null; quoted_deposit_cents: number | null; store_note: string | null;
  expires_at: string | null; created_at: string; order_id: string | null;
  products: { title: string; share_code: string } | null; organizations: { display_name: string } | null;
}

const SELECT = "id, status, quantity, start_on, end_on, business_name, message, quoted_subtotal_cents, quoted_deposit_cents, store_note, expires_at, created_at, order_id, products(title, share_code), organizations(display_name)";

export async function myQuotes(userId: string): Promise<RentalQuote[]> {
  const { data } = await (await createSupabaseServerClient()).from("rental_quotes").select(SELECT).eq("customer_profile_id", userId).order("created_at", { ascending: false }).limit(50);
  return (data ?? []) as unknown as RentalQuote[];
}

export async function storeQuotes(orgId: string): Promise<RentalQuote[]> {
  const { data } = await (await createSupabaseServerClient()).from("rental_quotes").select(SELECT).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100);
  return ((data ?? []) as unknown as RentalQuote[]).sort((a, b) => Number(b.status === "requested") - Number(a.status === "requested"));
}

const known = (m: string) => ["not_signed_in", "listing_unavailable", "own_listing", "invalid_quantity", "invalid_dates", "message_required", "too_many_open",
  "not_allowed", "already_answered", "invalid_amount", "duplicate"].find((k) => m.includes(k)) ?? (m.includes("rental_quotes_one_open") ? "already_open" : "failed");

export async function requestQuote(input: { shareCode: string; quantity: number; start: string; end: string; business: string; message: string }): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("request_rental_quote", {
    p_share_code: input.shareCode, p_quantity: input.quantity, p_start: input.start, p_end: input.end, p_business: input.business || null, p_message: input.message,
  });
  return error ? known(error.message) : null;
}

export async function answerQuote(id: string, input: { subtotalCents: number | null; depositCents: number | null; note: string; decline: boolean }): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("answer_rental_quote", {
    p_id: id, p_subtotal_cents: input.subtotalCents, p_deposit_cents: input.depositCents, p_note: input.note || null, p_decline: input.decline,
  });
  return error ? known(error.message) : null;
}

export async function withdrawQuote(id: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("withdraw_rental_quote", { p_id: id });
  return error ? known(error.message) : null;
}

/** Dollars typed by a person -> cents, or null. */
export function dollarsToCents(v: string): number | null {
  const s = v.trim().replace(/\s/g, "").replace(",", ".").replace(/^\$/, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
