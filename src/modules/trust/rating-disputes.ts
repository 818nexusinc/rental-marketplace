import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const KNOWN = ["reason_required", "already_disputed", "not_allowed", "too_long"] as const;
export type DisputeError = (typeof KNOWN)[number] | "failed";

/** The rated customer asks staff to look at a store's rating of them (once). */
export async function disputeCustomerRating(ratingId: string, reason: string): Promise<DisputeError | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("dispute_customer_rating", { p_rating_id: ratingId, p_reason: reason });
  if (!error) return null;
  return (KNOWN as readonly string[]).find((k) => error.message.includes(k)) as DisputeError | undefined ?? "failed";
}

export interface StaffRatingRow {
  id: string; store_name: string; customer_name: string | null; rating: number; note: string; rated_at: string; order_number: string;
  disputed_at: string | null; dispute_reason: string | null; hidden: boolean; hidden_reason: string | null;
}

/** Staff queue (service role): disputed, still-shown ratings first. */
export async function listCustomerRatingsForStaff(staffId: string): Promise<StaffRatingRow[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("staff_customer_ratings", { p_staff: staffId });
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffRatingRow[];
}

export async function moderateCustomerRating(ratingId: string, staffId: string, hide: boolean, reason: string): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("moderate_customer_rating", {
    p_rating_id: ratingId, p_staff: staffId, p_hide: hide, p_reason: reason || null,
  });
  return error?.message ?? null;
}
