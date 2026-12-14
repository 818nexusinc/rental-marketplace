import { LOGO_DATA_URL } from "@/components/brand-mark";
import { ImageResponse } from "next/og";
import { getPublicStorefront } from "@/modules/sharing/queries";

export const alt = "Store preview · Aperçu de la boutique";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const result = await getPublicStorefront(handle);
  const name = result?.store.display_name ?? "Store not available · Boutique non disponible";
  const verified = result?.store.badges.some((b) => b === "identity_document" || b === "business");
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", padding: 80, gap: 24, background: "#E0F3F0", fontFamily: "sans-serif" }}>
        <div style={{ fontSize: 72, fontWeight: 700, color: "#0B2636" }}>{name}</div>
        {result ? <div style={{ fontSize: 36, color: "#0C7A7B" }}>{`${result.store.listing_count} items to rent or buy`}</div> : null}
        {result?.store.service_area_text ? <div style={{ fontSize: 30, color: "#475569" }}>{result.store.service_area_text}</div> : null}
        {verified ? <div style={{ fontSize: 28, color: "#15803D" }}>✓ Verified vendor</div> : null}
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered to an image, not a page */}
        <img src={LOGO_DATA_URL} alt="Pluvo" width={202} height={120} />
      </div>
    ),
    size,
  );
}
