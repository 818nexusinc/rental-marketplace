import { LOGO_DATA_URL } from "@/components/brand-mark";
import { ImageResponse } from "next/og";
import { publicStorageUrl } from "@/lib/supabase/public";
import { formatCad } from "@/modules/sharing/format";
import { getPublicListing } from "@/modules/sharing/queries";

export const alt = "Listing preview · Aperçu de l’annonce";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Link preview for social posts: photo, title, price, rent/buy and verified badge count. */
export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const l = await getPublicListing(code);
  const title = l?.title ?? "Listing not available · Annonce non disponible";
  const prices = l
    ? [l.daily_rate_cents != null ? `Rent ${formatCad(l.daily_rate_cents)}/day` : null, l.sale_price_cents === 0 ? "FREE · giveaway" : l.sale_price_cents != null ? `Buy ${formatCad(l.sale_price_cents)}` : null]
        .filter(Boolean).join("  ·  ")
    : "";
  const verified = l?.vendor_badges.some((b) => b === "identity_document" || b === "business");
  const photo = l?.photo_paths[0] ? publicStorageUrl(l.photo_paths[0]) : null;

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff", fontFamily: "sans-serif" }}>
        {photo ? (
          <img src={photo} alt="" width={630} height={630} style={{ objectFit: "cover" }} />
        ) : (
          <div style={{ display: "flex", width: 630, height: 630, background: "#E0F3F0" }} />
        )}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: 48, width: 570, gap: 20 }}>
          <div style={{ fontSize: 52, fontWeight: 700, color: "#0B2636", lineHeight: 1.1 }}>{title}</div>
          <div style={{ fontSize: 32, color: "#0C7A7B" }}>{prices}</div>
          {l ? <div style={{ fontSize: 26, color: "#475569" }}>{[l.vendor_name, l.vendor_city].filter(Boolean).join(" · ")}</div> : null}
          {verified ? <div style={{ fontSize: 24, color: "#15803D" }}>✓ Verified vendor</div> : null}
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered to an image, not a page */}
          <img src={LOGO_DATA_URL} alt="Pluvo" width={168} height={100} style={{ marginTop: 12 }} />
        </div>
      </div>
    ),
    size,
  );
}
