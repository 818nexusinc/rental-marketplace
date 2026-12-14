import { requestLocale } from "@/lib/locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { TrackRecord, RatingBadge, StoreReviews } from "@/components/store-reviews";
import { StorePoliciesSection } from "@/components/store-policies";
import { VisitTracker } from "@/components/visit-tracker";
import { siteUrl } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { badgeLabels } from "@/modules/sharing/format";
import { verifiedDocumentKinds } from "@/modules/vendors/documents";
import { JsonLd } from "@/components/json-ld";
import { ListingCard } from "@/components/listing-card";
import { getPublicStorefront } from "@/modules/sharing/queries";

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const result = await getPublicStorefront(handle);
  if (!result) return { title: "Store not found", robots: { index: false } };
  const { store } = result;
  const description = store.bio?.slice(0, 160) ?? `${store.listing_count} items to rent or buy`;
  return {
    title: store.display_name,
    description,
    alternates: { canonical: `/v/${handle}` },
    openGraph: { title: store.display_name, description, type: "profile", url: `/v/${handle}`, locale: "en_CA", alternateLocale: ["fr_CA"] },
    twitter: { card: "summary_large_image", title: store.display_name, description },
  };
}

async function StorefrontView({ params, searchParams }: Props) {
  const { handle } = await params;
  const result = await getPublicStorefront(handle);
  if (!result) notFound();
  const { store, listings } = result;

  const sp = await searchParams;
  const locale = await requestLocale(sp.lang);
  const fr = locale === "fr-CA";
  const badges = badgeLabels(store.badges, locale);

  return (
    <main className="flex w-full flex-col">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6 sm:py-10">
          <div className="relative shrink-0">
            {store.logo_path ? (
              // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage
              <img src={publicStorageUrl(store.logo_path, "vendor-logos")} alt="" className="h-28 w-28 rounded-2xl border border-line object-cover shadow-card" />
            ) : (
              <span aria-hidden="true" className="flex h-28 w-28 items-center justify-center rounded-2xl bg-ink text-5xl font-semibold text-white">
                {store.display_name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-semibold leading-tight text-ink sm:text-5xl">{store.display_name}</h1>
            <JsonLd data={{ "@context": "https://schema.org", "@type": "Store", name: store.display_name, description: store.bio ?? undefined,
              areaServed: store.service_area_text ?? undefined, image: store.logo_path ? publicStorageUrl(store.logo_path, "vendor-logos") : undefined,
              sameAs: Object.values(store.social_profiles ?? {}).filter((u) => typeof u === "string" && u.startsWith("https://")) }} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <RatingBadge handle={store.handle} fr={fr} />
              {store.service_area_text ? (
                <span className="inline-flex items-center gap-1.5 text-zinc-700">
                  <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true"><path d="M10 18s6-5.5 6-10a6 6 0 10-12 0c0 4.5 6 10 6 10z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="10" cy="8" r="2" fill="currentColor" /></svg>
                  {store.service_area_text}
                </span>
              ) : null}
            </div>
            <TrackRecord handle={store.handle} fr={fr} />
            <Suspense fallback={null}><VerifiedDocuments handle={store.handle} fr={fr} /></Suspense>
            {badges.length ? (
              <ul className="flex flex-wrap gap-2">
                {badges.map((b) => (
                  <li key={b} className="inline-flex items-center gap-1 rounded-full bg-kelp-soft px-2.5 py-0.5 text-sm font-semibold text-kelp">
                    <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true"><path d="M2 7.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
                    {b}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-10 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
          {store.bio ? <p className="whitespace-pre-line text-lg leading-relaxed text-zinc-700">{store.bio}</p> : <span />}
          <div className="rounded-2xl border border-line bg-white p-5">
            <SharePanel
              baseUrl={siteUrl()}
              target={{ kind: "storefront", handle: store.handle }}
              text={fr ? `Découvrez ${store.display_name}` : `Check out ${store.display_name}`}
              imagePath={`/v/${store.handle}/opengraph-image`}
              locale={locale}
            framed={false}
            />
          </div>
        </div>

        <section aria-labelledby="items" className="flex flex-col gap-5">
          <h2 id="items" className="flex items-center gap-3 text-2xl font-semibold text-ink sm:text-3xl">
            {fr ? "Articles" : "Items"}
            <span className="rounded-full bg-fog px-3 py-0.5 font-sans text-base font-semibold">{listings.length}</span>
          </h2>
          {listings.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-lg text-zinc-700">{fr ? "Aucun article publié pour le moment." : "No items published yet."}</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
              {listings.map((l, i) => (
                <li key={l.share_code} className="enter" style={{ animationDelay: `${Math.min(i, 11) * 45}ms` }}>
                  <ListingCard listing={l} locale={locale} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <StorePoliciesSection handle={store.handle} fr={fr} />
        <StoreReviews handle={store.handle} fr={fr} />
      </div>

      <Suspense fallback={null}>
        <VisitTracker target={{ kind: "storefront", handle: store.handle }} searchParams={searchParams} locale={locale} />
      </Suspense>
    </main>
  );
}

export default function StorefrontPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-6xl px-6 py-10"><div className="h-40 animate-pulse rounded-2xl bg-fog" /></div>}>
      <StorefrontView {...props} />
    </Suspense>
  );
}

async function VerifiedDocuments({ handle, fr }: { handle: string; fr: boolean }) {
  const kinds = await verifiedDocumentKinds(handle);
  if (!kinds.length) return null;
  const label: Record<string, [string, string]> = { business_licence: ["Business licence verified", "Licence d'entreprise vérifiée"], permit: ["Permit verified", "Permis vérifié"],
    registration: ["Business registration verified", "Immatriculation vérifiée"], other: ["Documents verified", "Documents vérifiés"] };
  return (
    <ul className="flex flex-wrap gap-2">
      {kinds.map((k) => <li key={k} className="rounded-full bg-kelp-soft px-2.5 py-0.5 text-sm font-semibold text-kelp">{label[k]?.[fr ? 1 : 0]}</li>)}
    </ul>
  );
}
