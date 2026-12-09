import Link from "next/link";
import { publicStorageUrl } from "@/lib/supabase/public";
import type { ListingCard as Card } from "@/modules/catalogue/browse";
import { badgeLabels, formatCad, type Locale } from "@/modules/sharing/format";

export function ListingCard({ listing, locale }: { listing: Card; locale: Locale }) {
  const fr = locale === "fr-CA";
  const verified = badgeLabels(listing.vendor_badges, locale).length > 0;
  const href = fr ? `/l/${listing.share_code}?lang=fr` : `/l/${listing.share_code}`;
  return (
    <Link href={href} className="group flex flex-col gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-emerald-600">
      {listing.photo_paths[0] ? (
        // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload
        <img src={publicStorageUrl(listing.photo_paths[0])} alt="" loading="lazy"
          className="aspect-square w-full rounded-xl object-cover transition group-hover:opacity-90" />
      ) : (
        <div className="aspect-square w-full rounded-xl bg-zinc-100" aria-hidden="true" />
      )}
      <div className="flex flex-col gap-0.5">
        <span className="line-clamp-2 font-medium text-zinc-900 group-hover:underline">{listing.title}</span>
        <span className="text-sm text-zinc-700">
          {[
            listing.daily_rate_cents != null ? `${formatCad(listing.daily_rate_cents, locale)}${fr ? "/jour" : "/day"}` : null,
            listing.sale_price_cents != null ? `${fr ? "Achat" : "Buy"} ${formatCad(listing.sale_price_cents, locale)}` : null,
          ].filter(Boolean).join(" · ")}
        </span>
        <span className="text-xs text-zinc-500">
          {listing.vendor_name}{listing.vendor_city ? ` · ${listing.vendor_city}` : ""}
          {verified ? <span className="ml-1 text-emerald-800">· {fr ? "Vérifié" : "Verified"}</span> : null}
        </span>
      </div>
    </Link>
  );
}
