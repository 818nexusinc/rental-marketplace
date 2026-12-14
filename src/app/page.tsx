import Image from "next/image";
import Link from "next/link";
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

// Deposit, vendor insurance and an insured order are different things (see src/modules/protection).
const PROTECTION: { term: Text; meaning: Text }[] = [
  {
    term: { en: "Security deposit", fr: "Dépôt de garantie" },
    meaning: { en: "A refundable hold on your card. It is not insurance.", fr: "Une retenue remboursable sur votre carte. Ce n'est pas une assurance." },
  },
  {
    term: { en: "Vendor insurance", fr: "Assurance du vendeur" },
    meaning: { en: "The store's own policy. It does not automatically cover your order.", fr: "La police de la boutique. Elle ne couvre pas automatiquement votre commande." },
  },
  {
    term: { en: "Insured order", fr: "Commande assurée" },
    meaning: { en: "Shown only when an insurer has confirmed cover for that specific order.", fr: "Affiché seulement lorsqu'un assureur a confirmé la couverture de cette commande précise." },
  },
];

const Tick = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-kelp" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>
);

function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="page-x pt-16 sm:pt-20">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 id={id} className="text-2xl font-bold sm:text-[28px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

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

      <Section id="protection" title={fr ? "La protection, en mots simples" : "Protection, in plain words"}>
        <dl className="grid gap-6 border-t border-line pt-6 md:grid-cols-3 md:gap-10">
          {PROTECTION.map((p) => (
            <div key={p.term.en}>
              <dt className="font-semibold">{t(p.term)}</dt>
              <dd className="mt-1 text-zinc-600">{t(p.meaning)}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <section aria-labelledby="sell" className="page-x py-16 sm:py-20">
        <div className="grid overflow-hidden rounded-2xl bg-ink text-white md:grid-cols-2">
          <div className="flex flex-col items-start justify-center gap-4 p-7 sm:p-12">
            <h2 id="sell" className="text-[28px] font-bold leading-tight sm:text-4xl">{fr ? "Des choses à louer ou à vendre?" : "Have things to rent out or sell?"}</h2>
            <p className="max-w-md text-lg text-zinc-300">
              {fr
                ? "Prenez quelques photos et c'est en ligne en une minute. Partagez-le sur Facebook ou Instagram. Vous gardez 90 % de chaque commande."
                : "Snap a few photos and it's live in a minute. Share it to Facebook or Instagram. You keep 90% of every order, paid to your bank."}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <Link href="/post" className="press inline-flex h-12 items-center rounded-lg bg-white px-6 font-semibold text-ink hover:bg-zinc-100">
                {fr ? "Publier un article" : "Post an item"}
              </Link>
              <Link href="/sell/onboarding" className="font-semibold text-white underline underline-offset-4">{fr ? "Ou ouvrir une boutique d'entreprise" : "Or open a business store"}</Link>
            </div>
          </div>
          <div className="relative order-first min-h-52 md:order-none md:min-h-80">
            <Image src="/images/sell-store.webp" alt={fr ? "La vitrine d'une boutique locale" : "A local shop front"} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
        </div>
      </section>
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
