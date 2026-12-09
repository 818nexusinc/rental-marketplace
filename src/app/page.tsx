import Link from "next/link";
import { Suspense } from "react";
import { BuoyBands } from "@/components/buoy-mark";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { publicStorageUrl } from "@/lib/supabase/public";
import { listListingCities, searchListings, type ListingCard } from "@/modules/catalogue/browse";
import { parseBrowseFilters } from "@/modules/catalogue/filters";
import { listCategories, type CategoryOption } from "@/modules/listings/service";
import { badgeLabels, formatCad, type Locale } from "@/modules/sharing/format";
import { HomeHero, type HeroMode, type HeroTag } from "./home-hero";

type Text = { en: string; fr: string };

// A real sequence, so the steps are numbered.
const steps: { title: Text; body: Text; tone: string }[] = [
  {
    title: { en: "Find it", fr: "Trouvez" },
    body: {
      en: "Search by town and dates. Availability is live, so nothing gets double-booked.",
      fr: "Cherchez par ville et par dates. Les disponibilités sont en direct, sans double réservation.",
    },
    tone: "bg-rent text-white",
  },
  {
    title: { en: "Book it", fr: "Réservez" },
    body: {
      en: "See the rent, deposit and HST before you pay. Cancel up to 48 hours before your start date for a full refund.",
      fr: "Voyez la location, le dépôt et la TVH avant de payer. Annulez jusqu'à 48 heures avant le début pour un remboursement complet.",
    },
    tone: "bg-buy text-ink",
  },
  {
    title: { en: "Pick up and return", fr: "Récupérez et rapportez" },
    body: {
      en: "Meet at the vendor's pickup spot or get it delivered. Photos at handover protect both of you.",
      fr: "Rendez-vous au lieu de cueillette ou faites-vous livrer. Les photos à la remise vous protègent tous les deux.",
    },
    tone: "bg-give text-ink",
  },
];

const protectionTerms: { term: Text; meaning: Text; tone: string }[] = [
  {
    term: { en: "Security deposit", fr: "Dépôt de garantie" },
    meaning: { en: "A refundable hold on your card. It is not insurance.", fr: "Une retenue remboursable sur votre carte. Ce n'est pas une assurance." },
    tone: "open:bg-rent-soft",
  },
  {
    term: { en: "Vendor insurance", fr: "Assurance du vendeur" },
    meaning: { en: "The vendor's own policy. It does not automatically cover your order.", fr: "La police du vendeur lui-même. Elle ne couvre pas automatiquement votre commande." },
    tone: "open:bg-buy-soft",
  },
  {
    term: { en: "Insured order", fr: "Commande assurée" },
    meaning: {
      en: "Shown only when an insurer has confirmed coverage for that specific order.",
      fr: "Affiché seulement lorsqu'un assureur a confirmé la couverture de cette commande précise.",
    },
    tone: "open:bg-kelp-soft",
  },
];

// Launch is province-wide; these are the places the first vendors are being recruited in.
const NB_CITIES = ["Moncton", "Saint John", "Fredericton", "Dieppe", "Riverview", "Miramichi", "Edmundston", "Bathurst", "Campbellton", "Oromocto", "Sackville", "Shediac"];

const CHIP_DOTS = ["bg-rent", "bg-buy", "bg-give", "bg-kelp"];

function toTag(l: ListingCard, locale: Locale, mode: HeroMode): HeroTag {
  const fr = locale === "fr-CA";
  // Whole dollars read better on a small tag: "$28", not "$28.00".
  const cad = (cents: number) => formatCad(cents, locale).replace(/[.,]00(?=\D|$)/, "");
  const rent = mode === "rent" && l.daily_rate_cents != null;
  const price = mode === "give" ? (fr ? "Gratuit" : "Free") : rent ? cad(l.daily_rate_cents!) : cad(l.sale_price_cents ?? 0);
  return {
    href: fr ? `/l/${l.share_code}?lang=fr` : `/l/${l.share_code}`,
    title: l.title,
    price,
    unit: rent ? (fr ? "/jour" : "/day") : null,
    place: l.vendor_city,
    photoUrl: l.photo_paths[0] ? publicStorageUrl(l.photo_paths[0]) : null,
    verified: badgeLabels(l.vendor_badges, locale).length > 0,
  };
}

/** Until a mode has listings, its tags point to categories instead, so nothing on the line is made up. */
function categoryTags(categories: CategoryOption[], locale: Locale, mode: HeroMode): HeroTag[] {
  const fr = locale === "fr-CA";
  const browseMode = mode === "give" ? "free" : mode;
  const offer = mode === "rent" ? "rent" : "sale";
  return categories.filter((c) => c.allowed_offer_types.includes(offer)).slice(0, 4).map((c) => ({
    href: `/browse?mode=${browseMode}&category=${c.slug}${fr ? "&lang=fr" : ""}`,
    title: fr ? c.name_fr : c.name_en,
    price: mode === "rent" ? (fr ? "À louer" : "To rent") : mode === "buy" ? (fr ? "À vendre" : "For sale") : (fr ? "Gratuit" : "Free"),
    unit: null,
    place: (fr ? c.examples_fr : c.examples_en) ?? null,
    photoUrl: null,
    verified: false,
  }));
}

function HomeSections({ locale, categories }: { locale: Locale; categories: CategoryOption[] }) {
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const lang = fr ? "&lang=fr" : "";
  return (
    <>
      <section aria-labelledby="categories" className="mx-auto w-full max-w-6xl px-4 pt-16 sm:px-6">
        <h2 id="categories" className="text-2xl font-bold text-ink sm:text-3xl">{fr ? "Trouvez par catégorie" : "Find it by category"}</h2>
        <ul className="mt-6 flex flex-wrap gap-2.5">
          {categories.map((c, i) => (
            <li key={c.slug}>
              <Link href={`/browse?category=${c.slug}${lang}`}
                className="press inline-flex min-h-11 items-center gap-2.5 rounded-full border-2 border-ink bg-white px-4 font-semibold text-ink hover:bg-give">
                <span aria-hidden="true" className={`h-3 w-3 rounded-full ${CHIP_DOTS[i % 4]}`} />
                {fr ? c.name_fr : c.name_en}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how" className="mx-auto w-full max-w-6xl px-4 pt-20 sm:px-6">
        <h2 id="how" className="text-2xl font-bold text-ink sm:text-3xl">{fr ? "Comment fonctionne la location" : "How renting works"}</h2>
        <ol className="mt-8 grid overflow-hidden rounded-[28px] border-2 border-ink bg-white md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title.en} className="flex flex-col gap-3 border-ink p-7 not-last:border-b-2 md:not-last:border-b-0 md:not-last:border-r-2">
              <span aria-hidden="true" className={`flex h-14 w-14 items-center justify-center rounded-full border-2 border-ink font-display text-2xl font-extrabold ${s.tone}`}>{i + 1}</span>
              <h3 className="text-xl font-bold text-ink">{t(s.title)}</h3>
              <p className="leading-relaxed text-zinc-700">{t(s.body)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="protection" className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-20 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
        <div className="flex flex-col gap-4">
          <h2 id="protection" className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{fr ? "La protection, en mots simples" : "Protection, in plain words"}</h2>
          <p className="text-lg leading-relaxed text-zinc-700">
            {fr
              ? "Un dépôt, l'assurance du vendeur et une commande assurée sont trois choses différentes. Chaque commande indique lesquelles s'appliquent."
              : "A deposit, a vendor's insurance and an insured order are three different things. Every order shows which ones apply."}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {protectionTerms.map((x, i) => (
            <details key={x.term.en} open={i === 0} className={`group overflow-hidden rounded-3xl border-2 border-ink bg-white transition-colors ${x.tone}`}>
              <summary className="flex min-h-16 items-center justify-between gap-4 px-6 text-lg font-bold text-ink">
                {t(x.term)}
                <span aria-hidden="true" className="font-display text-2xl transition-transform duration-300 group-open:rotate-45">+</span>
              </summary>
              <p className="reveal px-6 pb-6 text-lg leading-relaxed text-ink">{t(x.meaning)}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="cities" className="mt-20 border-y-2 border-ink bg-rent text-white">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="cities" className="text-2xl font-bold sm:text-3xl">{fr ? "Partout au Nouveau-Brunswick" : "All across New Brunswick"}</h2>
          <p className="mt-3 max-w-2xl text-lg">
            {fr
              ? "Lancement dans toute la province, en français et en anglais, avec cueillette et livraison locales."
              : "Launching province-wide, in English and French, with local pickup and delivery."}
          </p>
          <ul className="mt-8 flex flex-wrap gap-x-7 gap-y-3">
            {NB_CITIES.map((c) => (
              <li key={c}>
                <Link href={`/browse?city=${encodeURIComponent(c)}${lang}`} className="inline-flex min-h-11 items-center gap-2.5 rounded-full text-lg font-bold text-white underline-offset-4 hover:underline">
                  <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-2 border-ink bg-give" />
                  {c}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="vendors" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid items-center gap-10 overflow-hidden rounded-[36px] bg-ink p-8 text-white sm:p-12 lg:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col gap-5">
            <h2 id="vendors" className="text-3xl font-bold leading-tight sm:text-4xl">{fr ? "Ouvrez votre boutique en un après-midi" : "Open your store in an afternoon"}</h2>
            <p className="text-lg leading-relaxed text-zinc-200">
              {fr
                ? "Publiez des articles à louer, à vendre ou à donner, choisissez vos lieux de cueillette et zones de livraison, puis partagez votre boutique sur Facebook, Instagram ou WhatsApp en un clic."
                : "List items to rent, sell or give away, set your pickup spots and delivery zones, then share your store to Facebook, Instagram or WhatsApp in one tap."}
            </p>
            <p className="text-zinc-300">
              {fr
                ? "La plateforme retient 10 % de chaque vente; vos clients paient le prix que vous fixez."
                : "The platform keeps 10% of each sale; your customers pay the price you set."}
            </p>
            <Link href="/sell/onboarding" className="press inline-flex min-h-13 items-center self-start rounded-full border-2 border-white bg-give px-7 text-lg font-bold text-ink">
              {fr ? "Ouvrir votre boutique" : "Open your store"}
            </Link>
          </div>
          <div aria-hidden="true" className="relative mx-auto w-full max-w-sm rotate-2 rounded-3xl bg-white p-5 text-ink transition-transform duration-500 hover:rotate-0">
            <div className="flex h-32 items-end rounded-2xl bg-buy p-4">
              <span className="font-display text-xl font-bold">{fr ? "Votre boutique" : "Your store"}</span>
            </div>
            <BuoyBands className="mt-4 overflow-hidden rounded-full" />
            <p className="mt-4 font-bold">{fr ? "Partager votre boutique" : "Share your store"}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
              {["Facebook", "Instagram", "WhatsApp", fr ? "Copier le lien" : "Copy link"].map((s) => (
                <span key={s} className="rounded-full border-2 border-ink px-3 py-1.5">{s}</span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

async function LocalizedHome() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  const [categories, cities, rent, buy, give] = await Promise.all([
    listCategories(),
    listListingCities().catch(() => [] as string[]),
    searchListings(parseBrowseFilters({ mode: "rent" })).catch(() => ({ items: [] as ListingCard[] })),
    searchListings(parseBrowseFilters({ mode: "buy" })).catch(() => ({ items: [] as ListingCard[] })),
    searchListings(parseBrowseFilters({ mode: "free" })).catch(() => ({ items: [] as ListingCard[] })),
  ]);
  const pick = (items: ListingCard[], mode: HeroMode) =>
    items.length >= 2 ? items.slice(0, 4).map((l) => toTag(l, locale, mode)) : categoryTags(categories, locale, mode);
  return (
    <>
      <HomeHero locale={locale} cities={cities} tags={{ rent: pick(rent.items, "rent"), buy: pick(buy.items, "buy"), give: pick(give.items, "give") }} />
      <HomeSections locale={locale} categories={categories} />
    </>
  );
}

export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<div className="min-h-[80vh] border-b-2 border-ink bg-rent-soft" />}>
        <LocalizedHome />
      </Suspense>
    </main>
  );
}
