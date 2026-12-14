import { HomeBanners, HomeCollections, HomeFeatured } from "./home-content";
import { HomeModes } from "./home-modes";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { searchListings, type ListingCard as Card } from "@/modules/catalogue/browse";
import { parseBrowseFilters } from "@/modules/catalogue/filters";
import type { Locale } from "@/modules/sharing/format";
import { latestRequests, type ItemRequest } from "@/modules/requests/service";
import { HeroCycle } from "./hero-cycle";

type Text = { en: string; fr: string };

const WAYS: { mode: "rent" | "buy" | "free"; mark: string; text: string; line: Text; label: Text; title: Text; cta: Text; img: string; alt: Text }[] = [
  {
    mode: "rent", mark: "mark-rent", text: "text-rent", img: "/images/hero-rent.webp",
    line: { en: "Tents, tools and gear from people nearby.", fr: "Tentes, outils et équipement près de chez vous." },
    label: { en: "Rent", fr: "Louer" },
    title: { en: "Rent it for the weekend", fr: "Louez-le pour la fin de semaine" },
    cta: { en: "Browse rentals", fr: "Voir les locations" },
    alt: { en: "A tent and two camp chairs set up in the forest", fr: "Une tente et deux chaises de camping installées en forêt" },
  },
  {
    mode: "buy", mark: "mark-buy", text: "text-buy", img: "/images/hero-buy.webp",
    line: { en: "New and used, from neighbours. Pick it up or get it delivered.", fr: "Neuf ou usagé, entre voisins. Passez le prendre ou faites-le livrer." },
    label: { en: "Buy", fr: "Acheter" },
    title: { en: "Buy from locals near you", fr: "Achetez à des gens d'ici" },
    cta: { en: "Shop now", fr: "Magasiner" },
    alt: { en: "Neighbours looking over used things at an outdoor sale", fr: "Des voisins regardent des objets usagés à une vente en plein air" },
  },
  {
    mode: "free", mark: "mark-give", text: "text-give", img: "/images/hero-give.webp",
    line: { en: "Free things for neighbours. No payment.", fr: "Des articles gratuits entre voisins. Sans paiement." },
    label: { en: "Give away", fr: "Donner" },
    title: { en: "Give it a new home", fr: "Donnez-lui une seconde vie" },
    cta: { en: "See free things", fr: "Voir les articles gratuits" },
    alt: { en: "One neighbour handing a box of things to another", fr: "Une voisine remet une boîte d'objets à une autre personne" },
  },
];

const ASSURANCES: Text[] = [
  { en: "Every member is checked", fr: "Chaque membre est vérifié" },
  { en: "Deposits are held, not charged", fr: "Les dépôts sont retenus, pas débités" },
  { en: "Stores are paid after the hand-over", fr: "Les boutiques sont payées après la remise" },
];

const Tick = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-kelp" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>
);

type Shelf = { items: Card[]; total: number };

function HomeView({ locale, rent, buy, free, wanted }: { locale: Locale; rent: Shelf; buy: Shelf; free: Shelf; wanted: ItemRequest[] }) {
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const l = fr ? "&lang=fr" : "";

  return (
    <>
      {/* The hero and its strip fill exactly the screen under the menu (see .fit-screen). */}
      <section aria-labelledby="hero" className="fit-screen flex flex-col">
        <HeroCycle fr={fr}
          ways={WAYS.map((w) => ({ mode: w.mode, label: t(w.label), title: t(w.title), line: t(w.line), cta: t(w.cta), img: w.img, alt: t(w.alt), href: `/browse?mode=${w.mode}${l}` }))} />
        <div className="shrink-0 border-b border-line">
          <ul className="page-x no-scrollbar flex gap-x-6 overflow-x-auto py-3 text-[13px] font-medium whitespace-nowrap text-zinc-600 sm:flex-wrap sm:justify-center sm:gap-x-10 sm:px-6 sm:py-4 sm:text-[15px] lg:px-8">
            {ASSURANCES.map((a) => <li key={a.en} className="flex items-start gap-2"><span className="mt-0.5"><Tick /></span>{t(a)}</li>)}
          </ul>
        </div>
      </section>
      <HomeModes locale={locale} rent={rent} buy={buy} free={free} wanted={wanted} />
      <Suspense fallback={null}><HomeBanners fr={fr} /></Suspense>
      <Suspense fallback={null}><HomeFeatured locale={locale} /></Suspense>
      <Suspense fallback={null}><HomeCollections locale={locale} /></Suspense>
    </>
  );
}

async function LocalizedHome({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale((await searchParams).lang, user?.locale);
  const empty = { items: [] as Card[], total: 0 };
  const [rent, buy, free, wanted] = await Promise.all([
    searchListings(parseBrowseFilters({ mode: "rent" })).catch(() => empty),
    searchListings(parseBrowseFilters({ mode: "buy" })).catch(() => empty),
    searchListings(parseBrowseFilters({ mode: "free" })).catch(() => empty),
    latestRequests(12).catch(() => [] as ItemRequest[]),
  ]);
  return <HomeView locale={locale} rent={{ items: rent.items, total: rent.total ?? rent.items.length }}
    buy={{ items: buy.items, total: buy.total ?? buy.items.length }} free={{ items: free.items, total: free.total ?? free.items.length }} wanted={wanted} />;
}

export default function Home({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  return (
    <main data-bleed className="flex w-full flex-1 flex-col">
      <Suspense fallback={<div className="min-h-[80vh]" />}>
        <LocalizedHome searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
