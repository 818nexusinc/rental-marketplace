import Image from "next/image";
import Link from "next/link";
import { HomeBanners, HomeCollections, HomeFeatured, HomeRequests } from "./home-content";
import { Suspense } from "react";
import { ListingCard } from "@/components/listing-card";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { searchListings, type ListingCard as Card } from "@/modules/catalogue/browse";
import { parseBrowseFilters } from "@/modules/catalogue/filters";
import { listCategories, type CategoryOption } from "@/modules/listings/service";
import type { Locale } from "@/modules/sharing/format";
import { HowItWorks } from "./how-it-works";
import { HeroCycle } from "./hero-cycle";

type Text = { en: string; fr: string };

/** Categories with a photo in public/images (see CREDITS.md there). */
const CATEGORY_PHOTOS = new Set([
  "tools-diy", "camping-outdoor", "photo-video", "audio-dj-lighting", "party-event", "sports-fitness", "furniture", "baby-kids",
  "home-garden", "electronics", "fashion-accessories", "cleaning", "kitchen-catering", "moving-handling", "arts-crafts", "education-training",
]);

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

/** Newest first, taking turns between rent, buy and free so the shelf shows all three. */
function mixShelf(lists: Card[][], max: number): Card[] {
  const out: Card[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      // A listing that rents and sells appears in both lists; show it once.
      if (l[i] && out.length < max && !seen.has(l[i].share_code)) { seen.add(l[i].share_code); out.push(l[i]); }
    }
  }
  return out;
}

function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-auto w-full max-w-7xl px-4 pt-16 sm:px-6 sm:pt-20 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 id={id} className="text-2xl font-bold sm:text-[28px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function HomeView({ locale, categories, shelf }: { locale: Locale; categories: CategoryOption[]; shelf: Card[] }) {
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const l = fr ? "&lang=fr" : "";
  const shown = categories.filter((c) => CATEGORY_PHOTOS.has(c.slug)).slice(0, 8);

  return (
    <>
      <section aria-labelledby="hero">
        <HeroCycle fr={fr}
          ways={WAYS.map((w) => ({ mode: w.mode, label: t(w.label), title: t(w.title), line: t(w.line), cta: t(w.cta), img: w.img, alt: t(w.alt), href: `/browse?mode=${w.mode}${l}` }))} />
        <div className="border-b border-line">
          <ul className="mx-auto grid w-full max-w-7xl gap-y-2 px-4 py-4 text-sm font-medium text-zinc-600 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-10 sm:px-6 sm:text-[15px] lg:px-8">
            {ASSURANCES.map((a) => <li key={a.en} className="flex items-start gap-2"><span className="mt-0.5"><Tick /></span>{t(a)}</li>)}
          </ul>
        </div>
      </section>
      <Suspense fallback={null}><HomeBanners fr={fr} /></Suspense>

      {shown.length ? (
        <Section id="categories" title={fr ? "Parcourir par catégorie" : "Browse by category"}
          action={<Link href={fr ? "/browse?lang=fr" : "/browse"} className="text-[15px] font-semibold text-rent hover:underline">{fr ? "Toutes les catégories" : "All categories"}</Link>}>
          <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-8">
            {shown.map((c) => (
              <li key={c.slug} className="w-28 shrink-0 sm:w-auto">
                <Link href={`/browse?category=${c.slug}${l}`} className="group flex flex-col gap-2 text-center text-sm font-semibold">
                  <span className="relative aspect-square overflow-hidden rounded-xl bg-fog">
                    <Image src={`/images/cat-${c.slug}.webp`} alt="" fill sizes="(min-width: 1024px) 12vw, (min-width: 640px) 25vw, 112px"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.06]" />
                  </span>
                  {fr ? c.name_fr : c.name_en}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Suspense fallback={null}><HomeFeatured locale={locale} /></Suspense>
      <Suspense fallback={null}><HomeCollections locale={locale} /></Suspense>
      <Suspense fallback={null}><HomeRequests locale={locale} /></Suspense>

      <Section id="popular" title={fr ? "Nouveautés près de chez vous" : "New near you"}
        action={
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {WAYS.map((w) => (
              <Link key={w.mode} href={`/browse?mode=${w.mode}${l}`}
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-line-strong px-3.5 text-sm font-semibold hover:border-ink">
                <span className={`mark ${w.mark}`} aria-hidden="true" />{t(w.label)}
              </Link>
            ))}
          </div>
        }>
        {shelf.length ? (
          <>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-5">
              {shelf.map((x) => <li key={x.share_code}><ListingCard listing={x} locale={locale} /></li>)}
            </ul>
            <div className="mt-10 text-center">
              <Link href={fr ? "/browse?lang=fr" : "/browse"} className="press inline-flex h-11 items-center rounded-lg border border-line-strong px-5 font-semibold hover:border-ink">
                {fr ? "Tout voir" : "See everything"}
              </Link>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-fog p-8">
            <p className="text-lg font-semibold">{fr ? "Les premiers articles arrivent bientôt." : "The first items are on their way."}</p>
            <p className="text-zinc-600">{fr ? "Ouvrez votre boutique et soyez parmi les premiers à publier." : "Open your store and be one of the first to list."}</p>
            <Link href="/sell/onboarding" className="press mt-1 inline-flex h-11 items-center rounded-lg bg-ink px-5 font-semibold text-white">{fr ? "Ouvrir une boutique" : "Open a store"}</Link>
          </div>
        )}
      </Section>

      <Section id="how" title={fr ? "Comment ça marche" : "How it works"}>
        <HowItWorks fr={fr} />
      </Section>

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

      <section aria-labelledby="sell" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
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

async function LocalizedHome() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  const empty = { items: [] as Card[] };
  const [categories, rent, buy, free] = await Promise.all([
    listCategories(),
    searchListings(parseBrowseFilters({ mode: "rent" })).catch(() => empty),
    searchListings(parseBrowseFilters({ mode: "buy" })).catch(() => empty),
    searchListings(parseBrowseFilters({ mode: "free" })).catch(() => empty),
  ]);
  return <HomeView locale={locale} categories={categories} shelf={mixShelf([rent.items, buy.items, free.items], 10)} />;
}

export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<div className="min-h-[80vh]" />}>
        <LocalizedHome />
      </Suspense>
    </main>
  );
}
