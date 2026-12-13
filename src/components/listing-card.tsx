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
  rent: { mark: "mark-rent", text: "text-rent", en: "For rent", fr: "À louer" },
  buy: { mark: "mark-buy", text: "text-buy", en: "For sale", fr: "À vendre" },
  free: { mark: "mark-give", text: "text-give", en: "Free", fr: "Gratuit" },
} as const;

const VerifiedIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-rent" role="img" aria-label="Verified">
    <path fill="currentColor" d="M12 1l2.6 2 3.3-.3.9 3.2 2.9 1.6-1.2 3.1 1.2 3.1-2.9 1.6-.9 3.2-3.3-.3L12 23l-2.6-2-3.3.3-.9-3.2-2.9-1.6L3.5 13 2.3 9.9l2.9-1.6.9-3.2 3.3.3z" />
    <path d="M8 12.3l2.6 2.6L16 9.5" fill="none" stroke="#fff" strokeWidth="2" />
  </svg>
);

export function ListingCard({ listing, locale, href: hrefOverride }: { listing: Card; locale: Locale; href?: string }) {
  const fr = locale === "fr-CA";
  const verified = badgeLabels(listing.vendor_badges, locale).length > 0;
  const href = hrefOverride ?? (fr ? `/l/${listing.share_code}?lang=fr` : `/l/${listing.share_code}`);
  const kind = cardKind(listing);
  const k = KIND[kind];
  // Whole dollars read better on a card: "$28", not "$28.00".
  const cad = (cents: number) => formatCad(cents, locale).replace(/[.,]00(?=\D|$)/, "");
  const alsoSale = kind === "rent" && listing.sale_price_cents != null && listing.sale_price_cents > 0;

  return (
    <Link href={href} className="group flex h-full min-w-0 flex-col rounded-xl">
      <div className="relative overflow-hidden rounded-xl bg-fog">
        {listing.photo_paths[0] ? (
          <ViewTransition name={`photo-${listing.share_code}`} share="morph" default="none">
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload */}
            <img src={publicStorageUrl(listing.photo_paths[0])} alt="" loading="lazy"
              className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
          </ViewTransition>
        ) : (
          <div className="flex aspect-square w-full items-center justify-center" aria-hidden="true">
            <svg viewBox="0 0 48 48" className="h-12 w-12 text-zinc-300"><path d="M8 14h32v24H8zM16 14l4-6h8l4 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="24" cy="26" r="6" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
          </div>
        )}
        <span className={`absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-xs font-bold shadow-ink-sm ${k.text}`}>
          <span className={`mark ${k.mark}`} aria-hidden="true" />{fr ? k.fr : k.en}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 pt-3">
        <span className="truncate text-[15px] font-semibold text-ink group-hover:underline">{listing.title}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-zinc-600">
          {verified ? <VerifiedIcon /> : null}
          <span className="truncate">
            {listing.vendor_name}{listing.vendor_city ? `, ${listing.vendor_city}` : ""}
            {listing.distance_km != null ? `, ${fr ? "≈" : "~"}${listing.distance_km} km` : ""}
          </span>
        </span>
        <span className="mt-1 text-base font-bold text-ink">
          {kind === "rent" ? (
            <>{cad(listing.daily_rate_cents!)}<span className="text-sm font-normal text-zinc-600">{fr ? " / jour" : " / day"}</span></>
          ) : kind === "free" ? (fr ? "Gratuit" : "Free") : cad(listing.sale_price_cents!)}
          {alsoSale ? <span className="text-sm font-normal text-zinc-600">{fr ? ` ou ${cad(listing.sale_price_cents!)} à l'achat` : ` or buy ${cad(listing.sale_price_cents!)}`}</span> : null}
        </span>
      </div>
    </Link>
  );
}
