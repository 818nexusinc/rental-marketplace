import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TrackRecord, RatingBadge } from "@/components/store-reviews";
import { SharePanel } from "@/components/share-panel";
import { VisitTracker } from "@/components/visit-tracker";
import { siteUrl } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { badgeLabels, formatCad, isGiveaway, offerLabels, pickLocale, type Locale } from "@/modules/sharing/format";
import { defaultShareText } from "@/modules/sharing/links";
import { getPublicListing, type PublicListing } from "@/modules/sharing/queries";
import { BuyBox } from "./buy-box";
import { GiveawayBox } from "./giveaway-box";
import { RentalDates } from "./rental-dates";

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const listing = await getPublicListing(code);
  if (!listing) return { title: "Listing not found", robots: { index: false } };
  const price = priceLine(listing, "en-CA");
  const description = [price, listing.vendor_city ? `${listing.vendor_city}, ${listing.vendor_province}` : null, listing.vendor_name]
    .filter(Boolean).join(" · ");
  return {
    title: listing.title,
    description,
    alternates: { canonical: `/l/${code}` },
    openGraph: { title: listing.title, description, type: "website", url: `/l/${code}`, locale: "en_CA", alternateLocale: ["fr_CA"] },
    twitter: { card: "summary_large_image", title: listing.title, description },
  };
}

function priceLine(l: PublicListing, locale: Locale): string {
  return offerLabels(l, locale);
}

async function ListingView({ params, searchParams }: Props) {
  const { code } = await params;
  const listing = await getPublicListing(code);
  if (!listing) notFound();

  const sp = await searchParams;
  const locale = pickLocale((await headers()).get("accept-language"), typeof sp.lang === "string" ? sp.lang : null);
  const fr = locale === "fr-CA";
  const canRent = listing.daily_rate_cents != null;
  const giveaway = isGiveaway(listing);
  const canBuy = listing.sale_price_cents != null && !giveaway;
  const badges = badgeLabels(listing.vendor_badges, locale);

  return (
    <article className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-10 lg:grid-cols-[3fr_2fr]">
      <div className="flex flex-col gap-4">
        {listing.photo_paths[0] ? (
          // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage; next/image remote config comes with the listing flow
          <img src={publicStorageUrl(listing.photo_paths[0])} alt={listing.title} className="aspect-[4/3] w-full rounded-2xl object-cover" />
        ) : (
          <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500">
            {fr ? "Aucune photo" : "No photo yet"}
          </div>
        )}
        <p className="whitespace-pre-line text-zinc-700">{listing.description}</p>
      </div>

      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <p className="text-sm text-zinc-500">{fr ? listing.category_name_fr : listing.category_name_en}</p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{listing.title}</h1>
          <p className="text-lg font-medium text-zinc-900">{priceLine(listing, locale)}</p>
          {canRent && listing.deposit_cents ? (
            <p className="text-sm text-zinc-600">
              {fr
                ? `Dépôt de garantie remboursable de ${formatCad(listing.deposit_cents, locale)} (ce n'est pas une assurance)`
                : `Refundable security deposit of ${formatCad(listing.deposit_cents, locale)} (this is not insurance)`}
            </p>
          ) : null}
        </header>

        <section className="rounded-xl border border-zinc-200 p-4">
          <p className="font-medium text-zinc-900">
            {listing.vendor_handle ? <a className="underline-offset-4 hover:underline" href={`/v/${listing.vendor_handle}`}>{listing.vendor_name}</a> : listing.vendor_name}
          </p>
          {listing.vendor_city ? <p className="text-sm text-zinc-600">{listing.vendor_city}, {listing.vendor_province}</p> : null}
          <RatingBadge shareCode={listing.share_code} fr={fr} />
          <TrackRecord shareCode={listing.share_code} fr={fr} />
          {badges.length ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {badges.map((b) => <li key={b} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{b}</li>)}
            </ul>
          ) : null}
        </section>

        {canRent ? (
          <Suspense fallback={<div className="h-64 rounded-xl border border-zinc-200" />}>
            <RentalDates listing={listing} locale={locale}
              start={typeof sp.start === "string" ? sp.start : undefined}
              end={typeof sp.end === "string" ? sp.end : undefined}
              bookingError={typeof sp.booking_error === "string" ? sp.booking_error : undefined}
              lang={fr ? "fr" : null} />
          </Suspense>
        ) : null}
        {giveaway ? (
          <Suspense fallback={<div className="h-40 rounded-xl border border-zinc-200" />}>
            <GiveawayBox listing={listing} locale={locale} lang={fr ? "fr" : null}
              claimError={typeof sp.claim_error === "string" ? sp.claim_error : undefined} />
          </Suspense>
        ) : null}
        {canBuy ? (
          <Suspense fallback={<div className="h-40 rounded-xl border border-zinc-200" />}>
            <BuyBox listing={listing} locale={locale} lang={fr ? "fr" : null}
              buyError={typeof sp.buy_error === "string" ? sp.buy_error : undefined} />
          </Suspense>
        ) : null}

        <SharePanel
          baseUrl={siteUrl()}
          target={{ kind: "listing", shareCode: listing.share_code }}
          text={defaultShareText(locale, { title: listing.title, vendorName: listing.vendor_name, canRent, canBuy, giveaway })}
          imagePath={`/l/${listing.share_code}/opengraph-image`}
          locale={locale}
        />
        <Suspense fallback={null}>
          <VisitTracker target={{ kind: "listing", shareCode: listing.share_code }} searchParams={searchParams} locale={locale} />
        </Suspense>
      </div>
    </article>
  );
}

export default function ListingPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-5xl px-6 py-10 text-zinc-500">Loading…</div>}>
      <ListingView {...props} />
    </Suspense>
  );
}
