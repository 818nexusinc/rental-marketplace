import { requestLocale } from "@/lib/locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { CompareBar, CompareToggle } from "@/components/compare-tray";
import { listingAttachments } from "@/modules/listings/catalog";
import { relatedCodes } from "@/modules/content/featured";
import { listingCardsByCodes } from "@/modules/catalogue/browse";
import { ListingCard } from "@/components/listing-card";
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
import { QuoteBox } from "./quote-box";
import { ListingHistory } from "./listing-history";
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
    canRent ? { label: fr ? "À louer" : "For rent", cls: "mark-rent" } : null,
    canBuy ? { label: fr ? "À vendre" : "For sale", cls: "mark-buy" } : null,
    giveaway ? { label: fr ? "Gratuit" : "Free", cls: "mark-give" } : null,
  ].filter((p): p is { label: string; cls: string } => p !== null);
  const category = fr ? listing.category_name_fr : listing.category_name_en;

  const vendor = (
    <section aria-label={fr ? "Vendeur" : "Vendor"} className="flex items-start gap-4 rounded-2xl border border-line bg-white p-5">
      <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink text-lg font-semibold text-white">
        {listing.vendor_name.trim().charAt(0).toUpperCase()}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm text-zinc-500">{giveaway ? (fr ? "Donné par" : "Given by") : canRent ? (fr ? "Loué par" : "Rented out by") : (fr ? "Vendu par" : "Sold by")}</p>
        <p className="font-semibold text-ink">
          {listing.vendor_handle ? <a className="hover:underline" href={`/v/${listing.vendor_handle}`}>{listing.vendor_name}</a> : listing.vendor_name}
        </p>
        {listing.vendor_city ? <p className="text-sm text-zinc-600">{listing.vendor_city}, {listing.vendor_province}</p> : null}
        <RatingBadge shareCode={listing.share_code} fr={fr} />
        <TrackRecord shareCode={listing.share_code} fr={fr} />
        {badges.length ? (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {badges.map((b) => (
              <li key={b} className="inline-flex items-center gap-1 rounded-full bg-kelp-soft px-2.5 py-0.5 text-xs font-semibold text-kelp">
                <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true"><path d="M2 7.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
                {b}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {listing.vendor_handle ? <a href={`/v/${listing.vendor_handle}`} className="hidden shrink-0 rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold text-ink hover:border-ink sm:inline-flex">{fr ? "Voir la boutique" : "View store"}</a> : null}
    </section>
  );

  // The page takes the colour of its main use case: rent (blue), buy (orange) or give away (teal).
  const theme = giveaway ? "theme-give" : canRent ? "theme-rent" : "theme-buy";
  const kindLabel = giveaway ? (fr ? "Gratuit" : "Free") : canRent ? (fr ? "Location" : "Renting") : (fr ? "Achat" : "Buying");

  return (
    <article className={`relative isolate mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 ${theme}`}>
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-accent-soft to-transparent sm:h-56 xl:-inset-x-24 xl:rounded-b-[40px]" />
      <nav aria-label={fr ? "Fil d'Ariane" : "Breadcrumb"} className="mb-4 flex flex-wrap items-center text-sm text-zinc-600">
        <span className="mr-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-semibold text-white"><span aria-hidden="true" className="mark bg-white" />{kindLabel}</span>
        <a href={`/browse${fr ? "?lang=fr" : ""}`} className="hover:text-ink hover:underline">{fr ? "Parcourir" : "Browse"}</a>
        <span aria-hidden="true" className="mx-2">/</span>
        <a href={`/browse?category=${listing.category_slug}${fr ? "&lang=fr" : ""}`} className="hover:text-ink hover:underline">{category}</a>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(360px,1fr)] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-8">
          <Gallery shareCode={listing.share_code} title={listing.title} noPhoto={fr ? "Aucune photo" : "No photo yet"}
            urls={listing.photo_paths.map((p) => publicStorageUrl(p))} />
          {listing.description ? (
            <section aria-labelledby="about" className="flex flex-col gap-3">
              <h2 id="about" className="text-xl font-semibold text-ink">{fr ? "À propos de cet article" : "About this item"}</h2>
              <p className="max-w-[70ch] whitespace-pre-line leading-relaxed text-zinc-700">{listing.description}</p>
            </section>
          ) : null}
          <Suspense fallback={null}><ListingFiles code={listing.share_code} fr={fr} /></Suspense>
          <Suspense fallback={null}><RentedTogether code={listing.share_code} locale={fr ? "fr-CA" : "en-CA"} /></Suspense>
          <div className="hidden lg:block">{vendor}</div>
        </div>

        <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
          <header className="flex flex-col gap-3">
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-zinc-700">
              {pills.map((p) => <li key={p.label} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`mark ${p.cls}`} />{p.label}</li>)}
            </ul>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-3xl">{listing.title}</h1>
            <CompareToggle code={listing.share_code} fr={fr} />
            <JsonLd data={{
              "@context": "https://schema.org", "@type": "Product", name: listing.title, description: listing.description || undefined,
              image: listing.photo_paths.slice(0, 5).map((p) => publicStorageUrl(p)),
              itemCondition: `https://schema.org/${listing.condition === "new" ? "NewCondition" : "UsedCondition"}`,
              brand: undefined,
              offers: [
                ...(listing.daily_rate_cents != null ? [{ "@type": "Offer", price: (listing.daily_rate_cents / 100).toFixed(2), priceCurrency: "CAD", availability: "https://schema.org/InStock",
                  priceSpecification: { "@type": "UnitPriceSpecification", price: (listing.daily_rate_cents / 100).toFixed(2), priceCurrency: "CAD", unitCode: "DAY" },
                  seller: { "@type": "Organization", name: listing.vendor_name }, businessFunction: "http://purl.org/goodrelations/v1#LeaseOut" }] : []),
                ...(listing.sale_price_cents != null ? [{ "@type": "Offer", price: (listing.sale_price_cents / 100).toFixed(2), priceCurrency: "CAD", availability: "https://schema.org/InStock",
                  seller: { "@type": "Organization", name: listing.vendor_name } }] : []),
              ],
            }} />
            <CompareBar fr={fr} />
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {canRent ? (
                <span className="text-2xl font-semibold text-ink tabular-nums">{whole(listing.daily_rate_cents!)}<span className="text-base font-normal text-zinc-600">{fr ? " /jour" : " /day"}</span></span>
              ) : null}
              {canRent && listing.weekly_rate_cents ? (
                <span className="text-zinc-700 tabular-nums">{whole(listing.weekly_rate_cents)}{fr ? " /semaine" : " /week"}</span>
              ) : null}
              {canBuy ? (
                <span className={canRent ? "text-zinc-700 tabular-nums" : "text-2xl font-semibold text-ink tabular-nums"}>
                  {canRent ? (fr ? "ou achat " : "or buy for ") : null}{whole(listing.sale_price_cents!)}
                </span>
              ) : null}
              {giveaway ? <span className="text-2xl font-semibold text-give">{fr ? "Gratuit" : "Free"}</span> : null}
            </p>
            {canBuy ? <Suspense fallback={null}><ListingHistory code={listing.share_code} fr={fr} /></Suspense> : null}
            {canRent && listing.deposit_cents ? (
              <p className="flex items-start gap-2 rounded-xl bg-rent-soft px-4 py-3 text-sm text-ink">
                <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-rent" aria-hidden="true"><path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
                {fr
                  ? `Dépôt de garantie remboursable de ${formatCad(listing.deposit_cents, locale)} (ce n'est pas une assurance)`
                  : `Refundable security deposit of ${formatCad(listing.deposit_cents, locale)} (this is not insurance)`}
              </p>
            ) : null}
          </header>

          {canRent ? (
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl border border-line bg-white" />}>
              <RentalDates listing={listing} locale={locale}
                start={typeof sp.start === "string" ? sp.start : undefined}
                end={typeof sp.end === "string" ? sp.end : undefined}
                bookingError={typeof sp.booking_error === "string" ? sp.booking_error : undefined}
                lang={fr ? "fr" : null} />
            </Suspense>
          ) : null}
          {canRent ? <QuoteBox listing={listing} locale={locale} lang={fr ? "fr" : null} error={typeof sp.quote_error === "string" ? sp.quote_error : undefined} /> : null}
          {giveaway ? (
            <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl border border-line bg-white" />}>
              <GiveawayBox listing={listing} locale={locale} lang={fr ? "fr" : null}
                claimError={typeof sp.claim_error === "string" ? sp.claim_error : undefined} />
            </Suspense>
          ) : null}
          {canBuy ? (
            <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl border border-line bg-white" />}>
              <BuyBox listing={listing} locale={locale} lang={fr ? "fr" : null}
                buyError={typeof sp.buy_error === "string" ? sp.buy_error : undefined} />
            </Suspense>
          ) : null}

          <div className="lg:hidden">{vendor}</div>

          <details className="rounded-2xl border border-line bg-white">
            <summary className="flex min-h-12 cursor-pointer items-center px-5 font-semibold text-ink">{fr ? "Partager cet article" : "Share this item"}</summary>
            <div className="border-t border-line p-5">
              <SharePanel
                baseUrl={siteUrl()}
                target={{ kind: "listing", shareCode: listing.share_code }}
                text={defaultShareText(locale, { title: listing.title, vendorName: listing.vendor_name, canRent, canBuy, giveaway })}
                imagePath={`/l/${listing.share_code}/opengraph-image`}
                locale={locale}
              />
            </div>
          </details>
          <Suspense fallback={null}>
            <VisitTracker target={{ kind: "listing", shareCode: listing.share_code }} searchParams={searchParams} locale={locale} />
          </Suspense>
        </div>
      </div>
    </article>
  );
}

export default function ListingPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr]"><div className="aspect-[4/3] animate-pulse rounded-2xl bg-fog" /><div className="h-80 animate-pulse rounded-2xl bg-fog" /></div>}>
      <ListingView {...props} />
    </Suspense>
  );
}

async function ListingFiles({ code, fr }: { code: string; fr: boolean }) {
  const files = await listingAttachments(code);
  if (!files.length) return null;
  return (
    <section aria-labelledby="files" className="flex flex-col gap-2">
      <h2 id="files" className="text-xl font-semibold text-ink">{fr ? "Documents" : "Documents"}</h2>
      <ul className="flex flex-col gap-1">
        {files.map((f) => (
          <li key={f.id}><a href={publicStorageUrl(f.path, "listing-files")} target="_blank" rel="noreferrer" className="font-medium text-rent underline">{f.title}</a>
            <span className="text-sm text-zinc-500"> · {Math.max(1, Math.round(f.bytes / 1024))} KB</span></li>
        ))}
      </ul>
    </section>
  );
}

async function RentedTogether({ code, locale }: { code: string; locale: "en-CA" | "fr-CA" }) {
  const cards = await listingCardsByCodes(await relatedCodes(code));
  if (!cards.length) return null;
  const fr = locale === "fr-CA";
  return (
    <section aria-labelledby="together" className="flex flex-col gap-3">
      <h2 id="together" className="text-xl font-semibold text-ink">{fr ? "Souvent loués ensemble" : "Often rented together"}</h2>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">{cards.slice(0, 6).map((l) => <li key={l.share_code}><ListingCard listing={l} locale={locale} /></li>)}</ul>
    </section>
  );
}
