import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EXPORT_SECTIONS, type DataExport } from "./schema";

type Query = { table: string; select: string; column: string };

const QUERIES: Record<(typeof EXPORT_SECTIONS)[number], Query> = {
  profile: { table: "profiles", select: "*", column: "id" },
  home_address: { table: "customer_home_addresses", select: "*", column: "profile_id" },
  verifications: { table: "verification_records", select: "kind, outcome, evidence_summary, decided_at, expires_at, is_sandbox", column: "profile_id" },
  orders: { table: "orders", select: "*, vendor_orders(fulfilment_method, delivery_fee_cents, organizations(display_name), order_items(*))", column: "customer_profile_id" },
  messages_sent: { table: "order_messages", select: "vendor_order_id, author_side, body, created_at", column: "author_profile_id" },
  reviews: { table: "store_reviews", select: "rating, body, item_title, status, vendor_reply, created_at", column: "author_profile_id" },
  ratings_received: { table: "customer_ratings", select: "rating, note, created_at, organizations(display_name)", column: "customer_profile_id" },
  stores: { table: "organization_members", select: "role, created_at, organizations(display_name, handle)", column: "profile_id" },
  emails: { table: "email_messages", select: "template, subject, to_email, status, created_at", column: "to_profile_id" },
  listing_drafts: { table: "ai_listing_drafts", select: "*", column: "profile_id" },
  privacy_requests: { table: "privacy_requests", select: "kind, reason, status, note, created_at, handled_at", column: "profile_id" },
};

/** Logs the download (at most 5 a day), then gathers everything tied to this person. */
export async function buildDataExport(user: { id: string; email: string | null }): Promise<{ ok: true; data: DataExport } | { ok: false; error: string }> {
  const { error: logError } = await (await createSupabaseServerClient()).rpc("log_data_export");
  if (logError) return { ok: false, error: logError.message.includes("too_many_exports") ? "too_many_exports" : "failed" };
  const db = createSupabaseAdminClient();
  const sections = await Promise.all(EXPORT_SECTIONS.map(async (name) => {
    const q = QUERIES[name];
    const { data, error } = await db.from(q.table).select(q.select).eq(q.column, user.id).limit(5000);
    if (error) throw new Error(`${name}: ${error.message}`);
    return [name, data ?? []] as const;
  }));
  return {
    ok: true,
    data: {
      generated_at: new Date().toISOString(),
      account: { id: user.id, email: user.email },
      note: "Your data on the marketplace. Card numbers are held by Stripe, not by us; ID images are held by Stripe Identity. Ask us if anything is missing or wrong.",
      ...Object.fromEntries(sections),
    } as DataExport,
  };
}

export async function requestClosure(reason: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("request_account_closure", { p_reason: reason || null });
  if (!error) return null;
  return error.message.includes("already_requested") ? "already_requested" : "failed";
}

export async function withdrawClosure(): Promise<void> {
  await (await createSupabaseServerClient()).rpc("withdraw_account_closure");
}

export async function myPrivacyRequests(): Promise<{ kind: string; status: string; created_at: string }[]> {
  const { data } = await (await createSupabaseServerClient()).from("privacy_requests").select("kind, status, created_at").order("created_at", { ascending: false }).limit(20);
  return (data ?? []) as { kind: string; status: string; created_at: string }[];
}
