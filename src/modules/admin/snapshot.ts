import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface PlatformSnapshot {
  members: number; newMembers7d: number;
  stores: number; liveListings: number;
  orders30d: number; paidCents30d: number;
  pendingCertificates: number; reportedReviews: number; disputedRatings: number;
  ordersByDay: { day: string; count: number }[];
}

const PAID = ["confirmed", "partially_fulfilled", "completed"];

/** Headline numbers for the staff overview. Staff-only callers; every count is read with the service key. */
export async function platformSnapshot(now = new Date()): Promise<PlatformSnapshot> {
  const db = createSupabaseAdminClient();
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count: n, error } = await q;
    if (error) throw new Error(error.message);
    return n ?? 0;
  };
  const head = { count: "exact" as const, head: true };
  const [members, newMembers7d, stores, liveListings, pendingCertificates, reportedReviews, disputedRatings, recent] = await Promise.all([
    count(db.from("profiles").select("id", head)),
    count(db.from("profiles").select("id", head).gte("created_at", since(7))),
    count(db.from("organizations").select("id", head)),
    count(db.from("products").select("id", head).eq("status", "published")),
    count(db.from("vendor_insurance_certificates").select("id", head).eq("review_status", "pending")),
    count(db.from("store_reviews").select("id", head).not("reported_at", "is", null).eq("status", "published")),
    count(db.from("customer_rating_moderation").select("rating_id", head).not("disputed_at", "is", null).eq("status", "shown")),
    db.from("orders").select("created_at, status, total_charged_cents").gte("created_at", since(30)).in("status", PAID).limit(5000),
  ]);
  if (recent.error) throw new Error(recent.error.message);
  const rows = (recent.data ?? []) as { created_at: string; status: string; total_charged_cents: number }[];
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const byDay = new Map<string, number>();
  for (let i = 13; i >= 0; i--) byDay.set(day(since(i)), 0);
  for (const r of rows) {
    const d = day(r.created_at);
    if (byDay.has(d)) byDay.set(d, byDay.get(d)! + 1);
  }
  return {
    members, newMembers7d, stores, liveListings, pendingCertificates, reportedReviews, disputedRatings,
    orders30d: rows.length,
    paidCents30d: rows.reduce((n, r) => n + Number(r.total_charged_cents), 0),
    ordersByDay: [...byDay].map(([d, c]) => ({ day: d, count: c })),
  };
}
