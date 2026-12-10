import { requestLocale } from "@/lib/locale";
import type { Metadata } from "next";
import Link from "next/link";
import { agentAvailable } from "@/modules/ai/runner";
import { conciergeAction } from "./actions";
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
  { key: "all", mode: null, mark: null, line: "after:bg-ink" },
  { key: "rent", mode: "rent", mark: "mark-rent", line: "after:bg-rent" },
  { key: "buy", mode: "buy", mark: "mark-buy", line: "after:bg-buy" },
  { key: "free", mode: "free", mark: "mark-give", line: "after:bg-give" },
] as const;

/** Each way to trade gets its own colour and words, so people always know which section they're in. */
const MODE_BAND = {
  rent: { theme: "theme-rent", mark: "mark-rent", label: { en: "Renting", fr: "Location" },
    title: { en: "Rent it near you", fr: "Louez près de chez vous" },
    sub: { en: "Pay by the day. A refundable deposit may be held on your card at pick-up; it is not insurance.", fr: "Payez à la journée. Un dépôt remboursable peut être retenu sur votre carte à la cueillette; ce n'est pas une assurance." } },
  buy: { theme: "theme-buy", mark: "mark-buy", label: { en: "Buying", fr: "Achat" },
    title: { en: "Buy from local stores", fr: "Achetez aux boutiques d'ici" },
    sub: { en: "Pay online, then pick it up or have the store deliver it.", fr: "Payez en ligne, puis passez le prendre ou faites-le livrer par la boutique." } },
  free: { theme: "theme-give", mark: "mark-give", label: { en: "Giving away", fr: "Dons" },
    title: { en: "Free to a good home", fr: "Gratuit, pour une seconde vie" },
    sub: { en: "Claim it, then pick it up in person. No payment involved.", fr: "Réservez-le, puis récupérez-le en personne. Aucun paiement." } },
} as const;

const pageBtn = "press inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-white px-5 font-semibold text-ink hover:border-ink";
const label = "text-sm font-semibold text-ink";

const tr = (key: Exclude<keyof typeof T, "results">, locale: Locale) => (locale === "fr-CA" ? T[key].fr : T[key].en);

function Filters({ f, categories, cities, locale, id }: { f: BrowseFilters; categories: CategoryOption[]; cities: string[]; locale: Locale; id: string }) {
  const fr = locale === "fr-CA";
  return (
    <form action="/browse" method="get" role="search" className="flex flex-col gap-5">
      {fr ? <input type="hidden" name="lang" value="fr" /> : null}
      {f.mode ? <input type="hidden" name="mode" value={f.mode} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-q`} className={label}>{tr("search", locale)}</label>
        <input id={`${id}-q`} name="q" type="search" defaultValue={f.q} placeholder={tr("placeholder", locale)} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-category`} className={label}>{tr("category", locale)}</label>
        <select id={`${id}-category`} name="category" defaultValue={f.category ?? ""} className={inputClass}>
          <option value="">{tr("allCategories", locale)}</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-city`} className={label}>{tr("city", locale)}</label>
        <select id={`${id}-city`} name="city" defaultValue={f.city ?? ""} className={inputClass}>
          <option value="">{tr("allCities", locale)}</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <fieldset className="flex flex-col gap-3 border-t border-line pt-5">
        <legend className="sr-only">{tr("near", locale)}</legend>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-near`} className={label}>{tr("near", locale)}</label>
          <input id={`${id}-near`} name="near" defaultValue={f.near ?? ""} placeholder={tr("nearPlaceholder", locale)} className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-radius`} className={label}>{tr("within", locale)}</label>
          <select id={`${id}-radius`} name="radius" defaultValue={String(f.radius)} className={inputClass}>
            {RADII_KM.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </div>
        <input type="hidden" name="lat" defaultValue={f.lat ?? ""} />
        <input type="hidden" name="lng" defaultValue={f.lng ?? ""} />
        <UseMyLocation label={tr("myLocation", locale)} busyLabel={tr("locating", locale)} deniedLabel={tr("denied", locale)} />
      </fieldset>
      <button type="submit" className={`${buttonClass} min-h-11 w-full justify-center`}>{tr("search", locale)}</button>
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

  const band = f.mode ? MODE_BAND[f.mode] : null;
  const conciergeOn = await agentAvailable("concierge").catch(() => false);
  return (
    <div lang={fr ? "fr-CA" : "en-CA"} className={`flex flex-col gap-6 ${band ? band.theme : ""}`}>
      <header className={`flex flex-col gap-1.5 rounded-2xl px-5 py-7 transition-colors sm:px-8 sm:py-10 ${band ? "bg-accent text-white" : "bg-fog text-ink"}`}>
        {band ? (
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-white/90"><span aria-hidden="true" className="mark bg-white" />{fr ? band.label.fr : band.label.en}</p>
        ) : null}
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{band ? (fr ? band.title.fr : band.title.en) : tr("heading", locale)}</h1>
        <p className={`max-w-2xl ${band ? "text-white/90" : "text-zinc-700"}`}>{band ? (fr ? band.sub.fr : band.sub.en) : tr("sub", locale)}</p>
        {conciergeOn ? (
          <form action={conciergeAction} className="mt-3 flex max-w-2xl flex-col gap-2 sm:flex-row">
            {lang ? <input type="hidden" name="lang" value="fr" /> : null}
            <label className="sr-only" htmlFor="need">{fr ? "Décrivez ce dont vous avez besoin" : "Describe what you need"}</label>
            <input id="need" name="need" maxLength={300} required minLength={3}
              placeholder={fr ? "Décrivez ce dont vous avez besoin, p. ex. « une tente pour 4 la fin de semaine prochaine à Dieppe »" : "Describe what you need, e.g. \"a tent for 4 next weekend near Dieppe\""}
              className="h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-white px-3 text-[15px] text-ink" />
            <button type="submit" className="h-11 rounded-lg bg-ink px-4 font-semibold text-white">{fr ? "Trouver" : "Find it"}</button>
          </form>
        ) : null}
        {sp.ai === "1" ? <p className={`text-sm ${band ? "text-white/90" : "text-zinc-600"}`}>{fr ? "Filtres suggérés par l'IA à partir de votre description : vérifiez-les." : "Filters suggested by AI from your description: check them."}</p> : null}
      </header>

      <nav aria-label={tr("all", locale)} className="no-scrollbar -mx-4 flex gap-6 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {MODE_TABS.map((m) => {
          const on = f.mode === m.mode;
          return (
            <Link key={m.key} href={browseHref({ ...f, mode: m.mode, page: 1, lang })} aria-current={on ? "page" : undefined}
              className={`relative inline-flex min-h-12 shrink-0 items-center gap-2 font-semibold after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full ${on ? `text-ink ${m.line}` : "text-zinc-500 after:bg-transparent hover:text-ink"}`}>
              {m.mark ? <span aria-hidden="true" className={`mark ${m.mark}`} /> : null}
              {tr(m.key, locale)}
            </Link>
          );
        })}
      </nav>

      <nav aria-label={tr("category", locale)} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {categories.map((c) => (
          <Link key={c.slug} href={browseHref({ ...f, category: f.category === c.slug ? null : c.slug, page: 1, lang })}
            aria-current={f.category === c.slug ? "true" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors ${f.category === c.slug ? "border-accent bg-accent text-white" : "border-line bg-white text-zinc-700 hover:border-line-strong hover:text-ink"}`}>
            {fr ? c.name_fr : c.name_en}
          </Link>
        ))}
      </nav>

      <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside>
          <details className="group rounded-xl border border-line bg-white lg:hidden">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 font-semibold text-ink">
              {fr ? "Filtres" : "Filters"}
              <span aria-hidden="true" className="text-zinc-500 transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <div className="border-t border-line p-4"><Filters id="m" f={f} categories={categories} cities={cities} locale={locale} /></div>
          </details>
          <div className="hidden lg:sticky lg:top-6 lg:block"><Filters id="d" f={f} categories={categories} cities={cities} locale={locale} /></div>
        </aside>

        <section aria-label={fr ? "Résultats" : "Results"} className="flex min-w-0 flex-col gap-5">
          {nearProblem ? <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-ink">{nearProblem}</p> : null}
          {items.length === 0 ? (
            <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-line-strong bg-white p-8 sm:p-10">
              <p className="max-w-lg text-lg font-medium text-ink">{filtered ? tr("none", locale) : tr("empty", locale)}</p>
              {filtered ? <Link href={browseHref({ lang })} className="font-semibold text-rent hover:underline">{fr ? "Effacer les filtres" : "Clear filters"}</Link>
                : <Link href="/sell/onboarding" className={buttonClass}>{tr("sell", locale)}</Link>}
            </div>
          ) : (
            <>
              <p className="text-sm text-zinc-600" aria-live="polite">
                <strong className="font-semibold text-ink">{(fr ? T.results.fr : T.results.en)(total)}</strong>
                {origin ? ` · ${tr("nearYou", locale)}` : ""}
              </p>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5">
                {items.map((l) => (
                  <li key={l.share_code}><ListingCard listing={l} locale={locale} /></li>
                ))}
              </ul>
              {pages > 1 ? (
                <nav aria-label="Pages" className="flex items-center justify-between gap-4 pt-2">
                  {f.page > 1 ? <Link href={browseHref({ ...f, page: f.page - 1, lang })} className={pageBtn}>{tr("prev", locale)}</Link> : <span />}
                  <span className="text-sm text-zinc-600 tabular-nums">{f.page} / {pages}</span>
                  {f.page < pages ? <Link href={browseHref({ ...f, page: f.page + 1, lang })} className={pageBtn}>{tr("next", locale)}</Link> : <span />}
                </nav>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function BrowsePage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
