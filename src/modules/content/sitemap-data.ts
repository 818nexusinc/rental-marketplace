import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface SitemapData { listings: { code: string; updated: string }[]; stores: string[]; pages: { slug: string; kind: string; updated: string }[]; collections: string[] }

/** Everything public worth indexing. Cached; staff can refresh it from Admin → Content. */
export async function sitemapData(): Promise<SitemapData> {
  "use cache";
  cacheTag("sitemap");
  cacheLife("hours");
  const db = createSupabasePublicClient();
  const empty: SitemapData = { listings: [], stores: [], pages: [], collections: [] };
  try {
    const [l, p, c] = await Promise.all([
      db.from("public_listings").select("share_code, updated_at, vendor_handle").limit(5000),
      db.from("site_pages").select("slug, kind, updated_at").eq("is_published", true).limit(1000),
      db.from("collections").select("slug").eq("is_published", true).limit(200),
    ]);
    const listings = (l.data ?? []) as { share_code: string; updated_at: string; vendor_handle: string | null }[];
    return {
      listings: listings.map((x) => ({ code: x.share_code, updated: x.updated_at })),
      stores: [...new Set(listings.map((x) => x.vendor_handle).filter((h): h is string => Boolean(h)))],
      pages: ((p.data ?? []) as { slug: string; kind: string; updated_at: string }[]).map((x) => ({ slug: x.slug, kind: x.kind, updated: x.updated_at })),
      collections: ((c.data ?? []) as { slug: string }[]).map((x) => x.slug),
    };
  } catch {
    return empty;
  }
}
