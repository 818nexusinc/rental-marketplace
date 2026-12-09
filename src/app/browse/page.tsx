import { requestLocale } from "@/lib/locale";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ListingCard } from "@/components/listing-card";
import { inputClass, buttonClass } from "@/components/form";
import { listListingCities, searchListings } from "@/modules/catalogue/browse";
import { browseHref, PAGE_SIZE, parseBrowseFilters, type BrowseFilters } from "@/modules/catalogue/filters";
import { listCategories, type CategoryOption } from "@/modules/listings/service";
import { type Locale } from "@/modules/sharing/format";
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
  all: { en: "Everything", fr: "Tout" },
  rent: { en: "Rent", fr: "Louer" },
  buy: { en: "Buy", fr: "Acheter" },
  free: { en: "Free", fr: "Gratuit" },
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

const MODE_TABS = [
  { key: "all", mode: null, on: "bg-ink text-white", dot: "bg-white" },
  { key: "rent", mode: "rent", on: "bg-rent text-white", dot: "bg-rent" },
  { key: "buy", mode: "buy", on: "bg-buy text-ink", dot: "bg-buy" },
  { key: "free", mode: "free", on: "bg-give text-ink", dot: "bg-give" },
] as const;

const pageBtn = "press inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-white px-5 font-bold text-ink hover:bg-give";

/** An empty washing line with three pegs: nothing hanging yet. */
function EmptyLine() {
  return (
    <svg viewBox="0 0 320 70" className="h-14 w-64" aria-hidden="true">
      <path d="M4 10 Q160 60 316 10" stroke="var(--color-ink)" strokeWidth="3" fill="none" />
      {[70, 160, 250].map((x, i) => (
        <rect key={x} x={x - 4} y={[24, 33, 24][i]} width="8" height="16" rx="2" fill={["var(--color-rent)", "var(--color-buy)", "var(--color-give)"][i]} stroke="var(--color-ink)" strokeWidth="2" />
      ))}
    </svg>
  );
}

const tr = (key: Exclude<keyof typeof T, "results">, locale: Locale) => (locale === "fr-CA" ? T[key].fr : T[key].en);

function Filters({ f, categories, cities, locale }: { f: BrowseFilters; categories: CategoryOption[]; cities: string[]; locale: Locale }) {
  const fr = locale === "fr-CA";
  return (
    <form action="/browse" method="get" role="search"
      className="grid gap-3 rounded-[28px] border-2 border-ink bg-white p-4 shadow-ink sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end sm:p-5">
      {fr ? <input type="hidden" name="lang" value="fr" /> : null}
      {f.mode ? <input type="hidden" name="mode" value={f.mode} /> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor="q" className="text-sm font-bold text-ink">{tr("search", locale)}</label>
        <input id="q" name="q" type="search" defaultValue={f.q} placeholder={tr("placeholder", locale)} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="category" className="text-sm font-bold text-ink">{tr("category", locale)}</label>
        <select id="category" name="category" defaultValue={f.category ?? ""} className={inputClass}>
          <option value="">{tr("allCategories", locale)}</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="city" className="text-sm font-bold text-ink">{tr("city", locale)}</label>
        <select id="city" name="city" defaultValue={f.city ?? ""} className={inputClass}>
          <option value="">{tr("allCities", locale)}</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <button type="submit" className={`${buttonClass} min-h-11`}>{tr("search", locale)}</button>
      <div className="flex flex-wrap items-end gap-3 border-t-2 border-dashed border-zinc-200 pt-3 sm:col-span-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="near" className="text-sm font-bold text-ink">{tr("near", locale)}</label>
          <input id="near" name="near" defaultValue={f.near ?? ""} placeholder={tr("nearPlaceholder", locale)} className={`${inputClass} w-56`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="radius" className="text-sm font-bold text-ink">{tr("within", locale)}</label>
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
  const locale = await requestLocale(sp.lang);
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
      <header className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-extrabold text-ink sm:text-5xl">{tr("heading", locale)}</h1>
          <p className="text-lg text-zinc-700">{tr("sub", locale)}</p>
        </div>
        <nav aria-label={tr("all", locale)} className="flex flex-wrap gap-2">
          {MODE_TABS.map((m) => {
            const on = f.mode === m.mode;
            return (
              <Link key={m.key} href={browseHref({ ...f, mode: m.mode, page: 1, lang })} aria-current={on ? "page" : undefined}
                className={`press inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-ink px-5 font-bold ${on ? `${m.on} shadow-ink-sm` : "bg-white text-ink hover:bg-fog"}`}>
                <span aria-hidden="true" className={`h-3 w-3 rounded-full border-2 border-ink ${m.dot}`} />
                {tr(m.key, locale)}
              </Link>
            );
          })}
        </nav>
      </header>

      <Filters f={f} categories={categories} cities={cities} locale={locale} />

      {nearProblem ? <p role="status" className="rounded-2xl border-2 border-amber-700 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">{nearProblem}</p> : null}
      {origin && items.length > 0 ? <p className="text-sm text-zinc-500">{tr("nearYou", locale)}</p> : null}

      <nav aria-label={tr("category", locale)} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:px-0">
        {categories.map((c) => (
          <Link key={c.slug} href={browseHref({ ...f, category: f.category === c.slug ? null : c.slug, page: 1, lang })}
            aria-current={f.category === c.slug ? "true" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-full border-2 px-4 text-sm font-bold transition-colors ${f.category === c.slug ? "border-ink bg-ink text-white" : "border-zinc-300 bg-white text-ink hover:border-ink hover:bg-give"}`}>
            {fr ? c.name_fr : c.name_en}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <div className="relative flex flex-col items-start gap-4 overflow-hidden rounded-[28px] border-2 border-dashed border-ink bg-white p-8 sm:p-10">
          <EmptyLine />
          <p className="max-w-lg text-lg font-semibold text-ink">{filtered ? tr("none", locale) : tr("empty", locale)}</p>
          {!filtered ? <Link href="/sell/onboarding" className={buttonClass}>{tr("sell", locale)}</Link> : null}
        </div>
      ) : (
        <>
          <p className="font-bold text-zinc-700" aria-live="polite">{(fr ? T.results.fr : T.results.en)(total)}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {items.map((l, i) => (
              <li key={l.share_code} className="animate-rise" style={{ animationDelay: `${Math.min(i, 11) * 45}ms` }}>
                <ListingCard listing={l} locale={locale} />
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav aria-label="Pages" className="flex items-center justify-between gap-4">
              {f.page > 1 ? <Link href={browseHref({ ...f, page: f.page - 1, lang })} className={pageBtn}>{tr("prev", locale)}</Link> : <span />}
              <span className="font-display font-bold text-ink">{f.page} / {pages}</span>
              {f.page < pages ? <Link href={browseHref({ ...f, page: f.page + 1, lang })} className={pageBtn}>{tr("next", locale)}</Link> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function BrowsePage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
