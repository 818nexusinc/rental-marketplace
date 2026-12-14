import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl().replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/sell", "/admin", "/account", "/orders", "/cart", "/invoice", "/quotes", "/join", "/post", "/api", "/embed", "/compare", "/agents", "/requests/mine"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
