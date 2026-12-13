import type { NextRequest } from "next/server";
import { siteUrl } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { formatCad } from "@/modules/sharing/format";
import { getPublicListing } from "@/modules/sharing/queries";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * A small card for one listing that stores can put on their own website with an iframe
 * (spec §81 embeddable product widgets). Public data only; links open the listing in a new tab.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const fr = request.nextUrl.searchParams.get("lang") === "fr";
  const listing = await getPublicListing(code).catch(() => null);
  const base = siteUrl().replace(/\/$/, "");
  if (!listing) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });
  const locale = fr ? "fr-CA" : "en-CA";
  const price = listing.daily_rate_cents != null
    ? `${formatCad(listing.daily_rate_cents, locale)}${fr ? "/jour" : "/day"}`
    : listing.sale_price_cents ? formatCad(listing.sale_price_cents, locale) : (fr ? "Gratuit" : "Free");
  const url = `${base}/l/${listing.share_code}?ref=embed${fr ? "&lang=fr" : ""}`;
  const photo = listing.photo_paths?.[0] ? publicStorageUrl(listing.photo_paths[0]) : null;
  const html = `<!doctype html><html lang="${fr ? "fr" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(listing.title)}</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#18202b}
a{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid #e2e5ea;border-radius:12px;text-decoration:none;color:inherit;background:#fff}
a:hover{border-color:#18202b}img{width:88px;height:88px;object-fit:cover;border-radius:8px;flex:none;background:#f3f4f6}
.t{font-weight:600;font-size:15px;line-height:1.3;margin:0 0 4px}.m{font-size:13px;color:#566070;margin:0}.p{font-weight:700;font-size:15px;margin:6px 0 0}
.c{margin-top:6px;display:inline-block;font-size:13px;font-weight:600;color:#1d4ed8}</style></head>
<body><a href="${esc(url)}" target="_blank" rel="noopener">${photo ? `<img src="${esc(photo)}" alt="">` : ""}<div>
<p class="t">${esc(listing.title)}</p><p class="m">${esc(listing.vendor_name)}${listing.vendor_city ? ` · ${esc(listing.vendor_city)}` : ""}</p>
<p class="p">${esc(price)}</p><span class="c">${listing.daily_rate_cents != null ? (fr ? "Voir les dates →" : "Check dates →") : (fr ? "Voir l'article →" : "View item →")}</span></div></a></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Content-Security-Policy": "frame-ancestors *" } });
}
