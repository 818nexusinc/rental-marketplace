import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { publicStorageUrl } from "@/lib/supabase/public";
import { listCategories } from "@/modules/listings/service";
import { latestRequests } from "@/modules/requests/service";
import { formatCad } from "@/modules/sharing/format";
import { rankBy, SITE_PAGES } from "./rank";

export interface Suggestions {
  listings: { href: string; title: string; image: string | null; price: string; mode: "rent" | "buy" | "free"; city: string }[];
  categories: { href: string; name: string }[];
  requests: { href: string; title: string; city: string }[];
  pages: { href: string; name: string }[];
}

interface Row {
  share_code: string; title: string; photo_paths: string[] | null; sale_price_cents: number | null; daily_rate_cents: number | null;
  vendor_city: string | null; category_name_en: string | null; category_name_fr: string | null;
}

/** Live listings whose words start with (or contain) what was typed. Cached briefly per query. */
async function listingMatches(q: string): Promise<Row[]> {
  "use cache";
  cacheTag("listings");
  cacheLife("minutes");
  // Search the database on the longest typed word (safe characters only), then rank here.
  const word = q.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, "")).sort((a, b) => b.length - a.length)[0] ?? "";
  if (word.length < 2) return [];
  const { data } = await createSupabasePublicClient().from("public_listings")
    .select("share_code, title, photo_paths, sale_price_cents, daily_rate_cents, vendor_city, category_name_en, category_name_fr")
    .ilike("title", `%${word}%`).order("updated_at", { ascending: false }).limit(40);
  return (data ?? []) as Row[];
}

/** What the header search suggests for what's been typed so far. */
export async function suggest(typed: string, fr: boolean): Promise<Suggestions> {
  const q = typed.trim().slice(0, 60);
  const empty: Suggestions = { listings: [], categories: [], requests: [], pages: [] };
  if (!q) return empty;
  const locale = fr ? "fr-CA" : "en-CA";
  const [rows, categories, requests] = await Promise.all([
    listingMatches(q).catch(() => [] as Row[]),
    listCategories().catch(() => []),
    latestRequests(60).catch(() => []),
  ]);
  const listings = rankBy(rows, q, (r) => [r.title, (fr ? r.category_name_fr : r.category_name_en) ?? ""], 5).map((r) => {
    const mode: "rent" | "buy" | "free" = r.daily_rate_cents != null ? "rent" : r.sale_price_cents === 0 ? "free" : "buy";
    const price = mode === "rent" ? `${formatCad(r.daily_rate_cents!, locale)}${fr ? "/jour" : "/day"}` : mode === "free" ? (fr ? "Gratuit" : "Free") : r.sale_price_cents != null ? formatCad(r.sale_price_cents, locale) : "";
    return { href: `/l/${r.share_code}`, title: r.title, image: r.photo_paths?.[0] ? publicStorageUrl(r.photo_paths[0]) : null, price, mode, city: r.vendor_city ?? "" };
  });
  return {
    listings,
    categories: rankBy(categories, q, (c) => [fr ? c.name_fr : c.name_en, (fr ? c.examples_fr : c.examples_en) ?? ""], 3)
      .map((c) => ({ href: `/browse?category=${c.slug}${fr ? "&lang=fr" : ""}`, name: fr ? c.name_fr : c.name_en })),
    requests: rankBy(requests, q, (r) => r.title, 3).map((r) => ({ href: `/requests/${r.id}`, title: r.title, city: r.city })),
    pages: rankBy(SITE_PAGES, q, (p) => [fr ? p.fr : p.en, p.keywords], 3).map((p) => ({ href: p.href, name: fr ? p.fr : p.en })),
  };
}
