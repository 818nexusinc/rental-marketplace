import Link from "next/link";
import type { Metadata } from "next";
import { HomeBanners, HomeCollections, HomeFeatured } from "./home-content";
import { HomeModes } from "./home-modes";
import { SectionScroller } from "@/components/home/section-scroller";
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
    line: { en: "Tools, tents and gear from neighbours near you.", fr: "Outils, tentes et équipement de vos voisins." },
    label: { en: "Rent", fr: "Louer" },
    title: { en: "Rent anything nearby.", fr: "Louez tout, tout près." },
    cta: { en: "Browse rentals", fr: "Voir les locations" },
    alt: { en: "A tent and two camp chairs set up in the forest", fr: "Une tente et deux chaises de camping installées en forêt" },
  },
  {
    mode: "buy", mark: "mark-buy", text: "text-buy", img: "/images/hero-buy.webp",
    line: { en: "New and pre-loved finds from local sellers.", fr: "Trouvailles neuves ou usagées de vendeurs d'ici." },
    label: { en: "Buy", fr: "Acheter" },
    title: { en: "Buy local. Save more.", fr: "Achetez local. Économisez." },
    cta: { en: "Shop now", fr: "Magasiner" },
    alt: { en: "Neighbours looking over used things at an outdoor sale", fr: "Des voisins regardent des objets usagés à une vente en plein air" },
  },
  {
    mode: "free", mark: "mark-give", text: "text-give", img: "/images/hero-give.webp",
    line: { en: "Furniture, toys and more, given away by neighbours.", fr: "Meubles, jouets et plus, donnés par vos voisins." },
    label: { en: "Give away", fr: "Donner" },
    title: { en: "Free stuff near you.", fr: "Du gratuit, tout près." },
    cta: { en: "See free things", fr: "Voir les articles gratuits" },
    alt: { en: "One neighbour handing a box of things to another", fr: "Une voisine remet une boîte d'objets à une autre personne" },
  },
];

/** Search title and description for the home page (the layout's template is skipped here). */
export const metadata: Metadata = {
  title: { absolute: "Pluvo | Rent, Buy & Give Away Locally in New Brunswick" },
  description: "Rent tools and gear, buy pre-loved finds and get free stuff from verified neighbours in Moncton, Saint John, Fredericton and all of New Brunswick.",
  alternates: { canonical: "/", languages: { "en-CA": "/", "fr-CA": "/?lang=fr" } },
  openGraph: {
    title: "Pluvo | Rent, Buy & Give Away Locally in New Brunswick",
    description: "Rent, buy, give away or ask for things with verified neighbours and local stores across New Brunswick.",
    url: "/", siteName: "Pluvo", locale: "en_CA", type: "website",
  },
};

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
      <SectionScroller />
      {/* The hero and its strip fill exactly the screen under the menu (see .fit-screen). */}
      <section aria-labelledby="home-title" className="fit-screen flex flex-col">
        <HeroCycle fr={fr} headline={fr ? "Louez, achetez et donnez localement au Nouveau-Brunswick" : "Rent, buy & give away locally in New Brunswick"}
          ways={WAYS.map((w) => ({ mode: w.mode, label: t(w.label), title: t(w.title), line: t(w.line), cta: t(w.cta), img: w.img, alt: t(w.alt), href: `/browse?mode=${w.mode}${l}` }))} />
        <div className="shrink-0 border-b border-line">
          <ul className="page-x no-scrollbar flex gap-x-6 overflow-x-auto py-3 text-[13px] font-medium whitespace-nowrap text-zinc-600 sm:flex-wrap sm:justify-center sm:gap-x-10 sm:px-6 sm:py-4 sm:text-[15px] lg:px-8">
            {/* The selling point for people already on Facebook Marketplace. */}
            <li><Link href="/sell/import" className="flex items-center gap-2 font-semibold text-[#1877F2] hover:underline"><svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" /></svg><span className="sm:hidden">{t({ en: "Bring your Facebook listings →", fr: "Apportez vos annonces Facebook →" })}</span><span className="hidden sm:inline">{t({ en: "On Facebook Marketplace? Bring your listings in one click", fr: "Sur Facebook Marketplace? Apportez vos annonces en un clic" })}</span></Link></li>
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
