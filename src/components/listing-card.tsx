import Link from "next/link";
import { ViewTransition } from "react";
import { publicStorageUrl } from "@/lib/supabase/public";
import type { ListingCard as Card } from "@/modules/catalogue/browse";
import { badgeLabels, formatCad, isGiveaway, type Locale } from "@/modules/sharing/format";

/** What the card leads with: rent, buy or free. Drives the colour band and the price line. */
export function cardKind(l: Pick<Card, "daily_rate_cents" | "sale_price_cents">): "rent" | "buy" | "free" {
  if (l.daily_rate_cents != null) return "rent";
  return isGiveaway(l) ? "free" : "buy";
}

const KIND = {
  rent: { band: "bg-rent", pill: "bg-rent text-white", en: "For rent", fr: "À louer" },
  buy: { band: "bg-buy", pill: "bg-buy text-ink", en: "For sale", fr: "À vendre" },
  free: { band: "bg-give", pill: "bg-give text-ink", en: "Free", fr: "Gratuit" },
} as const;

export function ListingCard({ listing, locale }: { listing: Card; locale: Locale }) {
  const fr = locale === "fr-CA";
  const verified = badgeLabels(listing.vendor_badges, locale).length > 0;
  const href = fr ? `/l/${listing.share_code}?lang=fr` : `/l/${listing.share_code}`;
  const kind = cardKind(listing);
  const k = KIND[kind];
  // Whole dollars read better on a card: "$28", not "$28.00".
  const cad = (cents: number) => formatCad(cents, locale).replace(/[.,]00(?=\D|$)/, "");
  const alsoSale = kind === "rent" && listing.sale_price_cents != null && listing.sale_price_cents > 0;

  return (
    <Link href={href}
      className="lift group flex h-full flex-col overflow-hidden rounded-3xl border-2 border-ink bg-white">
      <div className="relative">
        {listing.photo_paths[0] ? (
          <ViewTransition name={`photo-${listing.share_code}`} share="morph" default="none">
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload */}
            <img src={publicStorageUrl(listing.photo_paths[0])} alt="" loading="lazy"
              className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
          </ViewTransition>
        ) : (
          <div className="flex aspect-square w-full items-center justify-center bg-fog" aria-hidden="true">
            <svg viewBox="0 0 48 48" className="h-12 w-12 text-zinc-400"><path d="M8 14h32v24H8zM16 14l4-6h8l4 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="24" cy="26" r="6" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
          </div>
        )}
        <span className={`absolute left-3 top-3 rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-bold ${k.pill}`}>
          {fr ? k.fr : k.en}
        </span>
      </div>
      <div className={`h-1.5 ${k.band}`} aria-hidden="true" />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="line-clamp-2 font-bold leading-snug text-ink group-hover:underline">{listing.title}</span>
        <span className="font-display text-xl font-bold text-ink">
          {kind === "rent" ? (
            <>{cad(listing.daily_rate_cents!)}<span className="font-sans text-sm font-semibold text-zinc-600">{fr ? " /jour" : " /day"}</span></>
          ) : kind === "free" ? (fr ? "Gratuit" : "Free") : cad(listing.sale_price_cents!)}
        </span>
        {alsoSale ? (
          <span className="text-sm text-zinc-600">{fr ? "ou achat " : "or buy for "}{cad(listing.sale_price_cents!)}</span>
        ) : null}
        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-zinc-600">
          <span>{listing.vendor_name}{listing.vendor_city ? `, ${listing.vendor_city}` : ""}</span>
          {listing.distance_km != null ? <span>{fr ? "≈" : "~"}{listing.distance_km} km</span> : null}
          {verified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-kelp-soft px-2 py-0.5 text-xs font-bold text-kelp">
              <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true"><path d="M2 7.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
              {fr ? "Vérifié" : "Verified"}
            </span>
          ) : null}
        </span>
      </div>
    </Link>
  );
}
