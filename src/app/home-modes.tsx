import Link from "next/link";
import { CardCarousel } from "@/components/home/card-carousel";
import { FeatureSlides } from "@/components/home/feature-slides";
import { ListingCard } from "@/components/listing-card";
import type { ListingCard as Card } from "@/modules/catalogue/browse";
import type { ItemRequest } from "@/modules/requests/service";
import type { Locale } from "@/modules/sharing/format";
import { RequestCard } from "./requests/request-bits";

type Text = { en: string; fr: string };
type Mode = "rent" | "buy" | "free" | "want";

interface Band {
  mode: Mode;
  label: Text;
  title: Text;
  line: Text;
  shelf: Text;
  empty: Text;
  emptyCta: Text;
  emptyHref: string;
  href: string;
  images: { src: string; alt: Text }[];
  chip: string;
  button: string;
}

const BANDS: Band[] = [
  {
    mode: "rent", chip: "bg-rent", button: "bg-rent hover:bg-rent-dark",
    label: { en: "Rent", fr: "Louer" },
    title: { en: "Rent it, don't buy it", fr: "Louez-le au lieu de l'acheter" },
    line: { en: "Tools, gear and party kit from people and shops nearby, by the day or the week.", fr: "Outils, équipement et matériel de fête de gens et de boutiques près de chez vous, au jour ou à la semaine." },
    shelf: { en: "Ready to rent", fr: "Prêt à louer" },
    empty: { en: "Nothing to rent nearby yet. Got something people could borrow?", fr: "Rien à louer près de chez vous pour l'instant. Vous avez quelque chose à prêter?" },
    emptyCta: { en: "Rent something out", fr: "Mettre en location" }, emptyHref: "/post?mode=rent",
    href: "/browse?mode=rent",
    images: [
      { src: "/images/hero-rent.webp", alt: { en: "A tent set up in the woods", fr: "Une tente montée en forêt" } },
      { src: "/images/feature-tools-diy.webp", alt: { en: "A cordless drill", fr: "Une perceuse sans fil" } },
      { src: "/images/feature-party-event.webp", alt: { en: "A party speaker", fr: "Une enceinte de fête" } },
      { src: "/images/feature-photo-video.webp", alt: { en: "A camera", fr: "Un appareil photo" } },
      { src: "/images/feature-moving-handling.webp", alt: { en: "A camper trailer at dusk", fr: "Une roulotte au crépuscule" } },
    ],
  },
  {
    mode: "buy", chip: "bg-buy", button: "bg-buy hover:bg-buy-dark",
    label: { en: "Buy", fr: "Acheter" },
    title: { en: "Buy from neighbours", fr: "Achetez à vos voisins" },
    line: { en: "Pre-loved and new things from local sellers, paid safely in the app.", fr: "Des articles neufs ou usagés de vendeurs locaux, payés en toute sécurité dans l'application." },
    shelf: { en: "For sale near you", fr: "À vendre près de chez vous" },
    empty: { en: "Nothing for sale nearby yet. Clearing out a closet?", fr: "Rien à vendre près de chez vous pour l'instant. Vous videz un placard?" },
    emptyCta: { en: "Sell something", fr: "Vendre un article" }, emptyHref: "/post?mode=sell",
    href: "/browse?mode=buy",
    images: [
      { src: "/images/hero-buy.webp", alt: { en: "Items for sale", fr: "Articles à vendre" } },
      { src: "/images/feature-furniture.webp", alt: { en: "A green sofa", fr: "Un canapé vert" } },
      { src: "/images/feature-electronics.webp", alt: { en: "Headphones", fr: "Un casque d'écoute" } },
      { src: "/images/feature-fashion-accessories.webp", alt: { en: "A handbag", fr: "Un sac à main" } },
    ],
  },
  {
    mode: "free", chip: "bg-give", button: "bg-give hover:bg-give-dark",
    label: { en: "Give away", fr: "Donner" },
    title: { en: "Free to a good home", fr: "Gratuit pour une bonne maison" },
    line: { en: "Things people are giving away. Ask, pick up, enjoy.", fr: "Des choses que les gens donnent. Demandez, passez prendre, profitez." },
    shelf: { en: "Free right now", fr: "Gratuit en ce moment" },
    empty: { en: "No free items nearby yet. Have something to pass on?", fr: "Aucun article gratuit près de chez vous pour l'instant. Vous avez quelque chose à donner?" },
    emptyCta: { en: "Give something away", fr: "Donner un article" }, emptyHref: "/post?mode=give",
    href: "/browse?mode=free",
    images: [
      { src: "/images/hero-give.webp", alt: { en: "A box handed from one person to another", fr: "Une boîte remise d'une personne à une autre" } },
      { src: "/images/feature-baby-kids.webp", alt: { en: "A child playing with a toy", fr: "Un enfant qui joue avec un jouet" } },
      { src: "/images/feature-home-garden.webp", alt: { en: "A garden trowel and soil", fr: "Une truelle et du terreau" } },
      { src: "/images/feature-arts-crafts.webp", alt: { en: "An instant camera", fr: "Un appareil photo instantané" } },
    ],
  },
  {
    mode: "want", chip: "bg-want", button: "bg-want hover:bg-want-dark",
    label: { en: "Wanted", fr: "Recherché" },
    title: { en: "Wanted by neighbours", fr: "Recherché par vos voisins" },
    line: { en: "People nearby are looking for these. Have one? Rent it out, sell it or give it away.", fr: "Des gens près de chez vous cherchent ces articles. Vous en avez un? Louez-le, vendez-le ou donnez-le." },
    shelf: { en: "Looking for", fr: "Recherchés" },
    empty: { en: "No requests yet. Can't find something? Ask for it and people who have one will answer.", fr: "Aucune demande pour l'instant. Vous ne trouvez pas un article? Demandez-le et les gens qui l'ont répondront." },
    emptyCta: { en: "Ask for an item", fr: "Demander un article" }, emptyHref: "/requests/new",
    href: "/requests",
    images: [
      { src: "/images/feature-sports-fitness.webp", alt: { en: "A mountain biker on a trail", fr: "Un cycliste de montagne sur un sentier" } },
      { src: "/images/feature-audio-dj-lighting.webp", alt: { en: "A portable speaker", fr: "Une enceinte portative" } },
      { src: "/images/feature-kitchen-catering.webp", alt: { en: "A bright kitchen", fr: "Une cuisine lumineuse" } },
    ],
  },
];

/** Under the hero: one band each for Rent, Buy, Give away and Wanted. */
export function HomeModes({ locale, rent, buy, free, wanted }: {
  locale: Locale;
  rent: { items: Card[]; total: number };
  buy: { items: Card[]; total: number };
  free: { items: Card[]; total: number };
  wanted: ItemRequest[];
}) {
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const withLang = (href: string) => (fr ? `${href}${href.includes("?") ? "&" : "?"}lang=fr` : href);
  const data: Record<Mode, { listings?: Card[]; requests?: ItemRequest[]; total: number }> = {
    rent: { listings: rent.items.slice(0, 12), total: rent.total },
    buy: { listings: buy.items.slice(0, 12), total: buy.total },
    free: { listings: free.items.slice(0, 12), total: free.total },
    want: { requests: wanted.slice(0, 12), total: wanted.length },
  };

  return (
    <div className="flex flex-col">
      {BANDS.map((b, i) => {
        const d = data[b.mode];
        const count = d.listings?.length ?? d.requests?.length ?? 0;
        const showAll = withLang(b.href);
        const id = `band-${b.mode}`;
        return (
          <section key={b.mode} aria-labelledby={id} className={`page-x py-12 sm:py-16 ${i > 0 ? "border-t border-line" : ""}`}>
            <div className="grid items-stretch gap-6 lg:grid-cols-12 lg:gap-10">
              {/* Featured picture, alternating sides. */}
              <div className={`lg:col-span-5 ${i % 2 ? "lg:order-last" : ""}`}>
                <FeatureSlides label={t(b.title)} images={b.images.map((img) => ({ src: img.src, alt: t(img.alt) }))}>
                  <span className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider text-white ${b.chip}`}>{t(b.label)}</span>
                  <h2 id={id} className="max-w-md text-3xl font-bold leading-tight sm:text-4xl">{t(b.title)}</h2>
                  <p className="max-w-md text-white/85 sm:text-lg">{t(b.line)}</p>
                  <Link href={showAll} className="press inline-flex h-11 w-fit items-center gap-2 rounded-full bg-white pl-5 pr-2 font-semibold text-ink hover:bg-zinc-100">
                    {fr ? "Tout voir" : "Show all"}
                    <span aria-hidden="true" className={`grid size-7 place-items-center rounded-full text-white ${b.chip}`}>
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 10h11M11 5.5 15.5 10 11 14.5" /></svg>
                    </span>
                  </Link>
                </FeatureSlides>
              </div>

              {/* Three-across carousel of what's available. */}
              <div className="flex min-w-0 flex-col justify-center gap-5 lg:col-span-7">
                {count ? (
                  <CardCarousel fr={fr} label={t(b.shelf)}
                    header={
                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">
                          <span aria-hidden="true" className={`size-2 rounded-full ${b.chip}`} />{t(b.label)}
                        </p>
                        <h3 className="text-2xl font-bold">{t(b.shelf)}
                          {d.total > count ? <span className="ml-2 text-base font-medium text-zinc-500">{fr ? `${d.total} au total` : `${d.total} in all`}</span> : null}
                        </h3>
                      </div>
                    }>
                    {d.listings
                      ? d.listings.map((x) => <ListingCard key={x.share_code} listing={x} locale={locale} />)
                      : d.requests!.map((r) => <RequestCard key={r.id} r={r} fr={fr} />)}
                  </CardCarousel>
                ) : (
                  <div className="flex flex-col items-start gap-3 rounded-3xl border border-dashed border-line-strong p-8">
                    <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">
                      <span aria-hidden="true" className={`size-2 rounded-full ${b.chip}`} />{t(b.shelf)}
                    </p>
                    <p className="max-w-lg text-lg text-zinc-700">{t(b.empty)}</p>
                    <Link href={b.emptyHref} className={`press inline-flex h-11 items-center rounded-lg px-5 font-semibold text-white ${b.button}`}>{t(b.emptyCta)}</Link>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={showAll} className={`press inline-flex h-11 items-center gap-2 rounded-lg px-5 font-semibold text-white ${b.button}`}>
                    {fr ? `Tout voir : ${t(b.label).toLowerCase()}` : `Show all ${b.mode === "want" ? "requests" : b.mode === "free" ? "free items" : b.mode === "buy" ? "items for sale" : "rentals"}`}
                  </Link>
                  {b.mode === "want" ? (
                    <Link href="/requests/new" className="press inline-flex h-11 items-center rounded-lg border border-line-strong px-5 font-semibold hover:border-ink">{fr ? "Demander un article" : "Ask for an item"}</Link>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
