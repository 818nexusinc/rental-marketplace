import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface StoreRating { count: number; average: number }
export interface PublicReview { id: string; rating: number; body: string; item_title: string; author: string | null; created_at: string; vendor_reply: string | null; vendor_replied_at: string | null }

/** Public rating of a store (by handle) or of a listing's store (by share code). Cached briefly. */
export async function getStoreRating(by: { handle?: string; shareCode?: string }): Promise<StoreRating | null> {
  "use cache";
  cacheTag(by.handle ? `reviews:${by.handle}` : `reviews:code:${by.shareCode}`);
  cacheTag("reviews");
  cacheLife("minutes");
  const { data } = await createSupabasePublicClient().rpc("store_rating", { p_handle: by.handle ?? null, p_share_code: by.shareCode ?? null });
  const r = ((data ?? []) as { review_count: number; average_rating: number | null }[])[0];
  return r && r.review_count > 0 && r.average_rating != null ? { count: r.review_count, average: Number(r.average_rating) } : null;
}

export async function getStoreReviews(handle: string, limit = 20): Promise<PublicReview[]> {
  "use cache";
  cacheTag(`reviews:${handle}`);
  cacheTag("reviews");
  cacheLife("minutes");
  const { data } = await createSupabasePublicClient().rpc("store_reviews_public", { p_handle: handle, p_limit: limit, p_offset: 0 });
  return (data ?? []) as PublicReview[];
}

export interface MyReview { id: string; rating: number; body: string; vendor_reply: string | null; status: string }

/** Whether the signed-in customer can review an order, and their review if they left one. */
export async function reviewStateForOrder(orderId: string): Promise<{ canReview: boolean; reason: string | null; review: MyReview | null }> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("review_eligibility", { p_order_id: orderId });
  const e = ((data ?? []) as { can_review: boolean; reason: string | null; vendor_order_id: string | null }[])[0];
  let review: MyReview | null = null;
  if (e?.vendor_order_id && e.reason === "already_reviewed") {
    const { data: r } = await supabase.from("store_reviews").select("id, rating, body, vendor_reply, status").eq("vendor_order_id", e.vendor_order_id).maybeSingle();
    review = (r as MyReview | null) ?? null;
  }
  return { canReview: Boolean(e?.can_review), reason: e?.reason ?? null, review };
}

export async function submitReview(orderId: string, rating: number, body: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("submit_store_review", { p_order_id: orderId, p_rating: rating, p_body: body });
  if (!error) return { ok: true };
  const known = ["not_completed", "already_reviewed", "too_late", "not_your_order", "invalid_rating"].find((k) => error.message.includes(k));
  return { ok: false, error: known ?? "failed" };
}

export interface StoreReviewRow { id: string; rating: number; body: string; item_title: string; created_at: string; status: string;
  vendor_reply: string | null; reported_at: string | null; hidden_reason: string | null }

/** A store's reviews for its members (RLS: members only). */
export async function listStoreReviews(orgId: string): Promise<StoreReviewRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("store_reviews")
    .select("id, rating, body, item_title, created_at, status, vendor_reply, reported_at, hidden_reason")
    .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as StoreReviewRow[];
}

export async function replyToReview(reviewId: string, reply: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("reply_to_review", { p_review_id: reviewId, p_reply: reply });
  return error ? error.message : null;
}

export async function reportReview(reviewId: string, reason: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("report_review", { p_review_id: reviewId, p_reason: reason });
  return error ? error.message : null;
}

export interface StaffReviewRow extends StoreReviewRow { report_reason: string | null; organizations: { display_name: string; handle: string | null } | null }

/** Reported reviews first, then the newest (staff pages; caller checks the role). */
export async function listReviewsForStaff(): Promise<StaffReviewRow[]> {
  const { data, error } = await createSupabaseAdminClient().from("store_reviews")
    .select("id, rating, body, item_title, created_at, status, vendor_reply, reported_at, report_reason, hidden_reason, organizations(display_name, handle)")
    .order("reported_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StaffReviewRow[];
}

export async function moderateReview(reviewId: string, staffId: string, hide: boolean, reason: string): Promise<{ handle: string | null; error: string | null }> {
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("moderate_review", { p_review_id: reviewId, p_staff: staffId, p_hide: hide, p_reason: reason || null });
  const { data } = await db.from("store_reviews").select("organizations(handle)").eq("id", reviewId).maybeSingle();
  return { handle: (data as unknown as { organizations: { handle: string | null } | null } | null)?.organizations?.handle ?? null, error: error?.message ?? null };
}
