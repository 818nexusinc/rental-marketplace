import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

async function history(code: string) {
  "use cache";
  cacheTag(`listing:${code}`);
  cacheLife("minutes");
  const { data } = await createSupabasePublicClient().rpc("listing_history", { p_share_code: code });
  return ((data ?? []) as { ex_rental: boolean; times_rented: number }[])[0] ?? null;
}

/** "Ex-rental · rented 14 times here" for items a store sells after renting them out. */
export async function ListingHistory({ code, fr }: { code: string; fr: boolean }) {
  const h = await history(code).catch(() => null);
  if (!h?.ex_rental) return null;
  return (
    <p className="text-sm text-zinc-700">
      <span className="rounded-full bg-fog px-2.5 py-0.5 font-semibold">{fr ? "Ancien article de location" : "Ex-rental"}</span>
      {h.times_rented > 0 ? <span className="ml-2">{fr ? `Loué ${h.times_rented} fois ici` : `Rented ${h.times_rented} times here`}</span> : null}
    </p>
  );
}
