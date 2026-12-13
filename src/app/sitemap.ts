import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { siteUrl } from "@/lib/env";
import { sitemapData } from "@/modules/content/sitemap-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // per request, from cached data (refreshed from Admin → Content)
  const base = siteUrl().replace(/\/$/, "");
  const d = await sitemapData();
  const alt = (path: string) => ({ languages: { "en-CA": `${base}${path}`, "fr-CA": `${base}${path}${path.includes("?") ? "&" : "?"}lang=fr` } });
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1, alternates: alt("/") },
    { url: `${base}/browse`, changeFrequency: "hourly", priority: 0.9, alternates: alt("/browse") },
    { url: `${base}/faq`, changeFrequency: "monthly", priority: 0.5, alternates: alt("/faq") },
    { url: `${base}/blog`, changeFrequency: "weekly", priority: 0.5, alternates: alt("/blog") },
    ...d.listings.map((l) => ({ url: `${base}/l/${l.code}`, lastModified: l.updated, changeFrequency: "weekly" as const, priority: 0.8, alternates: alt(`/l/${l.code}`) })),
    ...d.stores.map((h) => ({ url: `${base}/v/${h}`, changeFrequency: "weekly" as const, priority: 0.6, alternates: alt(`/v/${h}`) })),
    ...d.pages.map((p) => ({ url: `${base}/${p.kind === "post" ? "blog" : "p"}/${p.slug}`, lastModified: p.updated, changeFrequency: "monthly" as const, priority: 0.4 })),
    ...d.collections.map((c) => ({ url: `${base}/c/${c}`, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
