import { requestLocale } from "@/lib/locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TrackRecord, RatingBadge } from "@/components/store-reviews";
import { SharePanel } from "@/components/share-panel";
import { VisitTracker } from "@/components/visit-tracker";
import { siteUrl } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { badgeLabels, formatCad, isGiveaway, offerLabels, type Locale } from "@/modules/sharing/format";
import { defaultShareText } from "@/modules/sharing/links";
import { getPublicListing, type PublicListing } from "@/modules/sharing/queries";
import { BuyBox } from "./buy-box";
import { GiveawayBox } from "./giveaway-box";
import { RentalDates } from "./rental-dates";
import { Gallery } from "./gallery";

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
  const locale = await requestLocale(sp.lang);
  const fr = locale === "fr-CA";
  const canRent = listing.daily_rate_cents != null;
  const giveaway = isGiveaway(listing);
  const canBuy = listing.sale_price_cents != null && !giveaway;
  const badges = badgeLabels(listing.vendor_badges, locale);

  const whole = (c: number) => formatCad(c, locale).replace(/[.,]00(?=\D|$)/, "");
  const pills = [
    canRent ? { label: fr ? "À louer" : "For rent", cls: "bg-rent text-white" } : null,
    canBuy ? { label: fr ? "À vendre" : "For sale", cls: "bg-buy text-ink" } : null,
    giveaway ? { label: fr ? "Gratuit" : "Free", cls: "bg-give text-ink" } : null,
  ].filter((p): p is { label: string; cls: string } => p !== null);

  return (
    <article className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
      <div className="flex flex-col gap-6">
        <Gallery shareCode={listing.share_code} title={listing.title} noPhoto={fr ? "Aucune photo" : "No photo yet"}
          urls={listing.photo_paths.map((p) => publicStorageUrl(p))} />
        {listing.description ? (
          <section aria-labelledby="about" className="flex flex-col gap-3">
            <h2 id="about" className="text-xl font-bold text-ink">{fr ? "À propos de cet article" : "About this item"}</h2>
            <p className="whitespace-pre-line text-lg leading-relaxed text-zinc-700">{listing.description}</p>
          </section>
        ) : null}
      </div>

      <div className="flex flex-col gap-5 lg:sticky lg:top-24 lg:self-start">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {pills.map((p) => <span key={p.label} className={`rounded-full border-2 border-ink px-3 py-0.5 text-sm font-bold ${p.cls}`}>{p.label}</span>)}
            <a href={`/browse?category=${listing.category_slug}${fr ? "&lang=fr" : ""}`} className="rounded-full px-2 py-0.5 text-sm font-semibold text-zinc-600 underline-offset-4 hover:underline">
              {fr ? listing.category_name_fr : listing.category_name_en}
            </a>
          </div>
          <h1 className="text-3xl font-extrabold leading-tight text-ink sm:text-4xl">{listing.title}</h1>
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {canRent ? (
              <span className="font-display text-3xl font-bold text-ink">{whole(listing.daily_rate_cents!)}<span className="font-sans text-base font-bold text-zinc-600">{fr ? " /jour" : " /day"}</span></span>
            ) : null}
            {canRent && listing.weekly_rate_cents ? (
              <span className="font-semibold text-zinc-700">{whole(listing.weekly_rate_cents)}{fr ? " /semaine" : " /week"}</span>
            ) : null}
            {canBuy ? (
              <span className={canRent ? "font-semibold text-zinc-700" : "font-display text-3xl font-bold text-ink"}>
                {canRent ? (fr ? "ou achat " : "or buy for ") : null}{whole(listing.sale_price_cents!)}
              </span>
            ) : null}
            {giveaway ? <span className="font-display text-3xl font-bold text-ink">{fr ? "Gratuit" : "Free"}</span> : null}
          </p>
          {canRent && listing.deposit_cents ? (
            <p className="flex items-start gap-2 rounded-2xl bg-rent-soft px-4 py-3 text-sm font-semibold text-ink">
              <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"><path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
              {fr
                ? `Dépôt de garantie remboursable de ${formatCad(listing.deposit_cents, locale)} (ce n'est pas une assurance)`
                : `Refundable security deposit of ${formatCad(listing.deposit_cents, locale)} (this is not insurance)`}
            </p>
          ) : null}
        </header>

        <section aria-label={fr ? "Vendeur" : "Vendor"} className="flex items-start gap-4 rounded-3xl border-2 border-ink bg-white p-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-give font-display text-lg font-bold text-ink">
            {listing.vendor_name.trim().charAt(0).toUpperCase()}
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-bold text-ink">
              {listing.vendor_handle ? <a className="underline-offset-4 hover:underline" href={`/v/${listing.vendor_handle}`}>{listing.vendor_name}</a> : listing.vendor_name}
            </p>
            {listing.vendor_city ? <p className="text-sm text-zinc-600">{listing.vendor_city}, {listing.vendor_province}</p> : null}
            <RatingBadge shareCode={listing.share_code} fr={fr} />
            <TrackRecord shareCode={listing.share_code} fr={fr} />
            {badges.length ? (
              <ul className="mt-1 flex flex-wrap gap-2">
                {badges.map((b) => (
                  <li key={b} className="inline-flex items-center gap-1 rounded-full bg-kelp-soft px-2.5 py-0.5 text-xs font-bold text-kelp">
                    <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true"><path d="M2 7.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
                    {b}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>

        {canRent ? (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl border-2 border-zinc-200 bg-white" />}>
            <RentalDates listing={listing} locale={locale}
              start={typeof sp.start === "string" ? sp.start : undefined}
              end={typeof sp.end === "string" ? sp.end : undefined}
              bookingError={typeof sp.booking_error === "string" ? sp.booking_error : undefined}
              lang={fr ? "fr" : null} />
          </Suspense>
        ) : null}
        {giveaway ? (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl border-2 border-zinc-200 bg-white" />}>
            <GiveawayBox listing={listing} locale={locale} lang={fr ? "fr" : null}
              claimError={typeof sp.claim_error === "string" ? sp.claim_error : undefined} />
          </Suspense>
        ) : null}
        {canBuy ? (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl border-2 border-zinc-200 bg-white" />}>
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
    <Suspense fallback={<div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.25fr_1fr]"><div className="aspect-[4/3] animate-pulse rounded-[28px] bg-fog" /><div className="h-80 animate-pulse rounded-3xl bg-fog" /></div>}>
      <ListingView {...props} />
    </Suspense>
  );
}
