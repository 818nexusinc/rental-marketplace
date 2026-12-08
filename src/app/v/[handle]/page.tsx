import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { VisitTracker } from "@/components/visit-tracker";
import { serverEnv } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { badgeLabels, formatCad, pickLocale } from "@/modules/sharing/format";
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
  const locale = pickLocale((await headers()).get("accept-language"), typeof sp.lang === "string" ? sp.lang : null);
  const fr = locale === "fr-CA";
  const env = serverEnv();
  const badges = badgeLabels(store.badges, locale);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {store.logo_path ? (
          // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage
          <img src={publicStorageUrl(store.logo_path, "vendor-logos")} alt="" className="h-20 w-20 rounded-2xl object-cover" />
        ) : null}
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{store.display_name}</h1>
          {store.service_area_text ? <p className="text-zinc-600">{store.service_area_text}</p> : null}
          {badges.length ? (
            <ul className="flex flex-wrap gap-2">
              {badges.map((b) => <li key={b} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{b}</li>)}
            </ul>
          ) : null}
        </div>
      </header>

      {store.bio ? <p className="max-w-3xl whitespace-pre-line text-zinc-700">{store.bio}</p> : null}

      <SharePanel
        baseUrl={env.NEXT_PUBLIC_SITE_URL}
        target={{ kind: "storefront", handle: store.handle }}
        text={fr ? `Découvrez ${store.display_name}` : `Check out ${store.display_name}`}
        imagePath={`/v/${store.handle}/opengraph-image`}
        locale={locale}
      />

      <section aria-labelledby="items" className="flex flex-col gap-4">
        <h2 id="items" className="text-xl font-semibold text-zinc-900">
          {fr ? `Articles (${listings.length})` : `Items (${listings.length})`}
        </h2>
        {listings.length === 0 ? (
          <p className="text-zinc-600">{fr ? "Aucun article publié pour le moment." : "No items published yet."}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((l) => (
              <li key={l.share_code} className="rounded-xl border border-zinc-200 p-4">
                <a href={`/l/${l.share_code}`} className="flex flex-col gap-1">
                  <span className="font-medium text-zinc-900">{l.title}</span>
                  <span className="text-sm text-zinc-600">
                    {[
                      l.daily_rate_cents != null ? (fr ? `Location ${formatCad(l.daily_rate_cents, locale)}/jour` : `Rent ${formatCad(l.daily_rate_cents, locale)}/day`) : null,
                      l.sale_price_cents != null ? (fr ? `Achat ${formatCad(l.sale_price_cents, locale)}` : `Buy ${formatCad(l.sale_price_cents, locale)}`) : null,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Suspense fallback={null}>
        <VisitTracker target={{ kind: "storefront", handle: store.handle }} searchParams={searchParams} locale={locale} />
      </Suspense>
    </main>
  );
}

export default function StorefrontPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-5xl px-6 py-10 text-zinc-500">Loading…</div>}>
      <StorefrontView {...props} />
    </Suspense>
  );
}
