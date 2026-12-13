import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function activeFeatured(limit = 8): Promise<{ id: string; share_code: string }[]> {
  "use cache";
  cacheTag("featured");
  cacheTag("listings");
  cacheLife("minutes");
  const { data, error } = await createSupabasePublicClient().rpc("active_featured", { p_limit: limit });
  return error ? [] : ((data ?? []) as { id: string; share_code: string }[]);
}

export async function countFeatured(ids: string[], click: boolean): Promise<void> {
  const clean = ids.filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 24);
  if (!clean.length) return;
  const { error } = await createSupabaseAdminClient().rpc("featured_event", { p_ids: clean, p_click: click });
  if (error) console.error("featured count failed", error.message);
}

export async function relatedCodes(shareCode: string): Promise<string[]> {
  "use cache";
  cacheTag("listings");
  cacheLife("hours");
  const { data, error } = await createSupabasePublicClient().rpc("related_listings", { p_share_code: shareCode, p_limit: 6 });
  return error ? [] : ((data ?? []) as string[]);
}
