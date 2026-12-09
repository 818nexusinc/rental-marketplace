import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { ListingCard } from "@/components/listing-card";
import { inputClass, buttonClass } from "@/components/form";
import { listListingCities, searchListings } from "@/modules/catalogue/browse";
import { browseHref, PAGE_SIZE, parseBrowseFilters, type BrowseFilters } from "@/modules/catalogue/filters";
import { listCategories, type CategoryOption } from "@/modules/listings/service";
import { pickLocale, type Locale } from "@/modules/sharing/format";
import { geocodeSearchOrigin, geocodingEnabled } from "@/modules/geo/geocode";
import { RADII_KM } from "@/modules/geo/geocode-parse";
import { UseMyLocation } from "./use-my-location";

type SP = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Browse rentals and items for sale in New Brunswick",
  description: "Rent or buy tools, party gear, cameras, camping equipment and more from verified people and businesses across New Brunswick.",
  alternates: { canonical: "/browse" },
};

const T = {
  heading: { en: "Rent or buy near you", fr: "Louer ou acheter près de chez vous" },
  sub: { en: "Items from verified people and businesses across New Brunswick.", fr: "Des articles de personnes et d'entreprises vérifiées partout au Nouveau-Brunswick." },
  search: { en: "Search", fr: "Rechercher" },
  placeholder: { en: "Tent, drill, projector…", fr: "Tente, perceuse, projecteur…" },
  category: { en: "Category", fr: "Catégorie" },
  allCategories: { en: "All categories", fr: "Toutes les catégories" },
  city: { en: "Town or city", fr: "Ville" },
  allCities: { en: "All of New Brunswick", fr: "Tout le Nouveau-Brunswick" },
  all: { en: "Rent or buy", fr: "Louer ou acheter" },
  rent: { en: "Rent", fr: "Louer" },
  buy: { en: "Buy", fr: "Acheter" },
  free: { en: "Free (giveaways)", fr: "Gratuit (à donner)" },
  none: { en: "Nothing matches yet. Try fewer words or another category.", fr: "Aucun résultat pour l'instant. Essayez moins de mots ou une autre catégorie." },
  empty: { en: "The first vendors are adding their items. Check back soon, or open your own store.", fr: "Les premiers vendeurs ajoutent leurs articles. Revenez bientôt ou ouvrez votre boutique." },
  sell: { en: "Open your store", fr: "Ouvrir ma boutique" },
  results: { en: (n: number) => `${n} ${n === 1 ? "item" : "items"}`, fr: (n: number) => `${n} ${n === 1 ? "article" : "articles"}` },
  near: { en: "Near (postal code or town)", fr: "Près de (code postal ou ville)" },
  nearPlaceholder: { en: "E1C 4P1 or Dieppe", fr: "E1C 4P1 ou Dieppe" },
  within: { en: "Within", fr: "Dans un rayon de" },
  myLocation: { en: "Use my location", fr: "Utiliser ma position" },
  locating: { en: "Finding you…", fr: "Localisation…" },
  denied: { en: "Location isn't available. Type a postal code instead.", fr: "Position non disponible. Entrez plutôt un code postal." },
  nearOff: { en: "Searching by postal code isn't switched on yet. Use your location or pick a town.", fr: "La recherche par code postal n'est pas encore activée. Utilisez votre position ou choisissez une ville." },
  nearUnknown: { en: "We couldn't find that place in New Brunswick.", fr: "Lieu introuvable au Nouveau-Brunswick." },
  nearYou: { en: "Nearest first. Distances are approximate.", fr: "Les plus proches d'abord. Distances approximatives." },
  prev: { en: "Previous", fr: "Précédent" },
  next: { en: "Next", fr: "Suivant" },
} as const;

const tr = (key: Exclude<keyof typeof T, "results">, locale: Locale) => (locale === "fr-CA" ? T[key].fr : T[key].en);

function Filters({ f, categories, cities, locale }: { f: BrowseFilters; categories: CategoryOption[]; cities: string[]; locale: Locale }) {
  const fr = locale === "fr-CA";
  return (
    <form action="/browse" method="get" role="search" className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto_auto] sm:items-end">
      {fr ? <input type="hidden" name="lang" value="fr" /> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor="q" className="text-sm font-medium text-zinc-900">{tr("search", locale)}</label>
        <input id="q" name="q" type="search" defaultValue={f.q} placeholder={tr("placeholder", locale)} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="category" className="text-sm font-medium text-zinc-900">{tr("category", locale)}</label>
        <select id="category" name="category" defaultValue={f.category ?? ""} className={inputClass}>
          <option value="">{tr("allCategories", locale)}</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="city" className="text-sm font-medium text-zinc-900">{tr("city", locale)}</label>
        <select id="city" name="city" defaultValue={f.city ?? ""} className={inputClass}>
          <option value="">{tr("allCities", locale)}</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">{tr("all", locale)}</legend>
        <select name="mode" defaultValue={f.mode ?? ""} aria-label={tr("all", locale)} className={inputClass}>
          <option value="">{tr("all", locale)}</option>
          <option value="rent">{tr("rent", locale)}</option>
          <option value="buy">{tr("buy", locale)}</option>
          <option value="free">{tr("free", locale)}</option>
        </select>
      </fieldset>
      <button type="submit" className={buttonClass}>{tr("search", locale)}</button>
      <div className="flex flex-wrap items-end gap-3 sm:col-span-5">
        <div className="flex flex-col gap-1">
          <label htmlFor="near" className="text-sm font-medium text-zinc-900">{tr("near", locale)}</label>
          <input id="near" name="near" defaultValue={f.near ?? ""} placeholder={tr("nearPlaceholder", locale)} className={`${inputClass} w-56`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="radius" className="text-sm font-medium text-zinc-900">{tr("within", locale)}</label>
          <select id="radius" name="radius" defaultValue={String(f.radius)} className={inputClass}>
            {RADII_KM.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </div>
        <input type="hidden" name="lat" defaultValue={f.lat ?? ""} />
        <input type="hidden" name="lng" defaultValue={f.lng ?? ""} />
        <UseMyLocation label={tr("myLocation", locale)} busyLabel={tr("locating", locale)} deniedLabel={tr("denied", locale)} />
      </div>
    </form>
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const locale = pickLocale((await headers()).get("accept-language"), typeof sp.lang === "string" ? sp.lang : null);
  const fr = locale === "fr-CA";
  const f = parseBrowseFilters(sp);
  const origin = f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : f.near ? await geocodeSearchOrigin(f.near) : null;
  const nearProblem = f.near && !origin ? (geocodingEnabled() ? tr("nearUnknown", locale) : tr("nearOff", locale)) : null;
  const [categories, cities, { items, total }] = await Promise.all([listCategories(), listListingCities(), searchListings(f, origin)]);
  const filtered = Boolean(f.q || f.category || f.city || f.mode || origin);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const lang = fr ? "fr" : null;

  return (
    <div lang={fr ? "fr-CA" : "en-CA"} className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{tr("heading", locale)}</h1>
        <p className="text-zinc-600">{tr("sub", locale)}</p>
      </header>

      <Filters f={f} categories={categories} cities={cities} locale={locale} />

      {nearProblem ? <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{nearProblem}</p> : null}
      {origin && items.length > 0 ? <p className="text-sm text-zinc-500">{tr("nearYou", locale)}</p> : null}

      <nav aria-label={tr("category", locale)} className="-mx-1 flex gap-2 overflow-x-auto pb-1">
        {categories.map((c) => (
          <Link key={c.slug} href={browseHref({ ...f, category: f.category === c.slug ? null : c.slug, page: 1, lang })}
            aria-current={f.category === c.slug ? "true" : undefined}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${f.category === c.slug ? "border-emerald-700 bg-emerald-700 text-white" : "border-zinc-300 text-zinc-800 hover:border-zinc-500"}`}>
            {fr ? c.name_fr : c.name_en}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-zinc-300 p-8 text-zinc-600">
          <p>{filtered ? tr("none", locale) : tr("empty", locale)}</p>
          {!filtered ? <Link href="/sell/onboarding" className={buttonClass}>{tr("sell", locale)}</Link> : null}
        </div>
      ) : (
        <>
          <p className="text-sm text-zinc-600" aria-live="polite">{(fr ? T.results.fr : T.results.en)(total)}</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((l) => <li key={l.share_code}><ListingCard listing={l} locale={locale} /></li>)}
          </ul>
          {pages > 1 ? (
            <nav aria-label="Pages" className="flex justify-between">
              {f.page > 1 ? <Link href={browseHref({ ...f, page: f.page - 1, lang })} className="underline">{tr("prev", locale)}</Link> : <span />}
              {f.page < pages ? <Link href={browseHref({ ...f, page: f.page + 1, lang })} className="underline">{tr("next", locale)}</Link> : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function BrowsePage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
