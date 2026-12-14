import Link from "next/link";
import { CardCarousel } from "@/components/home/card-carousel";
import { FeatureSlides } from "@/components/home/feature-slides";
import { ListingCard } from "@/components/listing-card";
import type { ListingCard as Card } from "@/modules/catalogue/browse";
import type { ItemRequest } from "@/modules/requests/service";
import type { Locale } from "@/modules/sharing/format";
import { DEMO, DemoCard, WantedCard } from "./home-demo";

/** Cards per band: two rows of three on wide screens. Examples fill the rest. */
const PER_BAND = 12;
/** Card photos sized so the band fits the screen: one row on phones and tablets, two on desktop (.band in globals.css). */
const CARD_IMG = "w-full h-[var(--band-card-img)]";

/** Soft colour each band is washed in. */
const TINT: Record<string, string> = { rent: "var(--color-rent-soft)", buy: "var(--color-buy-soft)", free: "var(--color-give-soft)", want: "var(--color-want-soft)" };

type Text = { en: string; fr: string };
type Mode = "rent" | "buy" | "free" | "want";

interface Band {
  mode: Mode;
  label: Text;
  title: Text;
  line: Text;
  shelf: Text;
  href: string;
  images: { src: string; alt: Text; caption: Text }[];
  steps: [Text, Text, Text];
  action: Text;
  /** The main button: says exactly where it goes. */
  cta: Text;
  actionHref: string;
  chip: string;
  button: string;
  panel: string;
  ink: string;
}

const BANDS: Band[] = [
  {
    mode: "rent", cta: { en: "Browse rentals", fr: "Voir les locations" }, chip: "bg-rent", button: "bg-rent hover:bg-rent-dark", panel: "bg-rent", ink: "text-rent",
    steps: [
      { en: "Find it nearby", fr: "Trouvez-le tout près" },
      { en: "Book and pay in the app", fr: "Réservez et payez dans l'appli" },
      { en: "Pick up, use, return", fr: "Récupérez, utilisez, rapportez" },
    ],
    action: { en: "Rent yours out", fr: "Louez le vôtre" }, actionHref: "/post?mode=rent",
    label: { en: "Rent", fr: "Louer" },
    title: { en: "Rent, don't buy.", fr: "Louez, n'achetez pas." },
    line: { en: "Tools, gear and party kit, by the day.", fr: "Outils, équipement et matériel de fête, à la journée." },
    shelf: { en: "Ready to rent", fr: "Prêt à louer" },
    href: "/browse?mode=rent",
    images: [
      { src: "/images/hero-rent.webp", alt: { en: "A tent set up in the woods", fr: "Une tente montée en forêt" }, caption: { en: "Camping? Rent the tent.", fr: "Camping? Louez la tente." } },
      { src: "/images/feature-tools-diy.webp", alt: { en: "A cordless drill", fr: "Une perceuse sans fil" }, caption: { en: "One shelf. One drill. One day.", fr: "Une tablette. Une perceuse. Une journée." } },
      { src: "/images/feature-party-event.webp", alt: { en: "A party speaker", fr: "Une enceinte de fête" }, caption: { en: "Party Saturday? Rent the sound.", fr: "Party samedi? Louez le son." } },
      { src: "/images/feature-photo-video.webp", alt: { en: "A camera", fr: "Un appareil photo" }, caption: { en: "Big day? Rent the camera.", fr: "Grand jour? Louez l'appareil." } },
      { src: "/images/feature-moving-handling.webp", alt: { en: "A camper trailer at dusk", fr: "Une roulotte au crépuscule" }, caption: { en: "Road trip? Rent the camper.", fr: "Virée? Louez la roulotte." } },
    ],
  },
  {
    mode: "buy", cta: { en: "Shop items for sale", fr: "Voir les articles à vendre" }, chip: "bg-buy", button: "bg-buy hover:bg-buy-dark", panel: "bg-buy", ink: "text-buy",
    steps: [
      { en: "Find it nearby", fr: "Trouvez-le tout près" },
      { en: "Pay safely in the app", fr: "Payez en sécurité dans l'appli" },
      { en: "Pick it up", fr: "Récupérez-le" },
    ],
    action: { en: "Sell something", fr: "Vendre un article" }, actionHref: "/post?mode=sell",
    label: { en: "Buy", fr: "Acheter" },
    title: { en: "Buy from neighbours.", fr: "Achetez à vos voisins." },
    line: { en: "Local finds, paid safely in the app.", fr: "Trouvailles locales, payées en sécurité dans l'appli." },
    shelf: { en: "For sale near you", fr: "À vendre près de chez vous" },
    href: "/browse?mode=buy",
    images: [
      { src: "/images/hero-buy.webp", alt: { en: "Items for sale", fr: "Articles à vendre" }, caption: { en: "Treasures, close to home.", fr: "Des trésors, tout près." } },
      { src: "/images/feature-furniture.webp", alt: { en: "A green sofa", fr: "Un canapé vert" }, caption: { en: "New place? Furnish for less.", fr: "Nouveau logis? Meublez pour moins." } },
      { src: "/images/feature-electronics.webp", alt: { en: "Headphones", fr: "Un casque d'écoute" }, caption: { en: "Great tech. Second-hand prices.", fr: "Bonne techno. Prix d'occasion." } },
      { src: "/images/feature-fashion-accessories.webp", alt: { en: "A handbag", fr: "Un sac à main" }, caption: { en: "Pre-loved style.", fr: "Du style, deuxième main." } },
    ],
  },
  {
    mode: "free", cta: { en: "See free items", fr: "Voir les articles gratuits" }, chip: "bg-give", button: "bg-give hover:bg-give-dark", panel: "bg-give", ink: "text-give",
    steps: [
      { en: "Spot it", fr: "Repérez-le" },
      { en: "Ask in the app", fr: "Demandez dans l'appli" },
      { en: "Pick up. Pay nothing.", fr: "Récupérez. Zéro frais." },
    ],
    action: { en: "Give something away", fr: "Donner un article" }, actionHref: "/post?mode=give",
    label: { en: "Give away", fr: "Donner" },
    title: { en: "Free to a good home.", fr: "Gratuit, à qui le veut." },
    line: { en: "Ask. Pick up. Enjoy.", fr: "Demandez. Récupérez. Profitez." },
    shelf: { en: "Free right now", fr: "Gratuit en ce moment" },
    href: "/browse?mode=free",
    images: [
      { src: "/images/hero-give.webp", alt: { en: "A box handed from one person to another", fr: "Une boîte remise d'une personne à une autre" }, caption: { en: "Too good to toss? Pass it on.", fr: "Trop beau pour jeter? Donnez-le." } },
      { src: "/images/feature-baby-kids.webp", alt: { en: "A child playing with a toy", fr: "Un enfant qui joue avec un jouet" }, caption: { en: "Outgrown? Pass it down.", fr: "Trop petit? Faites-le suivre." } },
      { src: "/images/feature-home-garden.webp", alt: { en: "A garden trowel and soil", fr: "Une truelle et du terreau" }, caption: { en: "Spring clean? Give it away.", fr: "Grand ménage? Donnez-le." } },
      { src: "/images/feature-arts-crafts.webp", alt: { en: "An instant camera", fr: "Un appareil photo instantané" }, caption: { en: "Your clutter. Their find.", fr: "Votre surplus. Leur trouvaille." } },
    ],
  },
  {
    mode: "want", cta: { en: "See requests", fr: "Voir les demandes" }, chip: "bg-want", button: "bg-want hover:bg-want-dark", panel: "bg-want", ink: "text-want",
    steps: [
      { en: "Ask for it", fr: "Demandez-le" },
      { en: "Neighbours answer", fr: "Les voisins répondent" },
      { en: "Rent, buy or get it free", fr: "Louez, achetez ou obtenez-le gratis" },
    ],
    action: { en: "Ask for an item", fr: "Demander un article" }, actionHref: "/requests/new",
    label: { en: "Wanted", fr: "Recherché" },
    title: { en: "Wanted nearby.", fr: "Recherché tout près." },
    line: { en: "Have one? Rent it, sell it or give it.", fr: "Vous l'avez? Louez-le, vendez-le ou donnez-le." },
    shelf: { en: "Looking for", fr: "Recherchés" },
    href: "/requests",
    images: [
      { src: "/images/feature-sports-fitness.webp", alt: { en: "A mountain biker on a trail", fr: "Un cycliste de montagne sur un sentier" }, caption: { en: "Need a bike? Just ask.", fr: "Besoin d'un vélo? Demandez." } },
      { src: "/images/feature-audio-dj-lighting.webp", alt: { en: "A portable speaker", fr: "Une enceinte portative" }, caption: { en: "Someone nearby has it.", fr: "Quelqu'un tout près l'a." } },
      { src: "/images/feature-kitchen-catering.webp", alt: { en: "A bright kitchen", fr: "Une cuisine lumineuse" }, caption: { en: "Ask. Neighbours answer.", fr: "Demandez. Les voisins répondent." } },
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
    rent: { listings: rent.items.slice(0, PER_BAND), total: rent.total },
    buy: { listings: buy.items.slice(0, PER_BAND), total: buy.total },
    free: { listings: free.items.slice(0, PER_BAND), total: free.total },
    want: { requests: wanted.slice(0, PER_BAND), total: wanted.length },
  };

  return (
    <div className="flex flex-col">
      {BANDS.map((b, i) => {
        const d = data[b.mode];
        const count = d.listings?.length ?? d.requests?.length ?? 0;
        const showAll = withLang(b.href);
        const id = `band-${b.mode}`;
        // Teal takes white text; the bright brand colours (green, yellow, coral) take navy.
        const light = b.mode === "rent";
        const p = light
          ? { text: "text-white", soft: "text-white/90", tag: "bg-white/20", step: "bg-white/12", num: `bg-white ${b.ink}`, solid: `bg-white hover:bg-zinc-100 ${b.ink}`, dot: "bg-rent text-white", ghost: "border-white/70 text-white hover:border-white hover:bg-white/10" }
          : { text: "text-ink", soft: "text-ink/85", tag: "bg-white/55", step: "bg-white/45", num: "bg-ink text-white", solid: "bg-ink text-white hover:bg-zinc-800", dot: "bg-white text-ink", ghost: "border-ink/60 text-ink hover:border-ink hover:bg-white/25" };
        return (
          <section key={b.mode} aria-labelledby={id}
            // Each band is washed in its own soft colour and blends into its neighbours (.band in globals.css).
            style={{ "--tint": TINT[b.mode], "--tint-prev": i > 0 ? TINT[BANDS[i - 1].mode] : "#fff", "--tint-next": i < BANDS.length - 1 ? TINT[BANDS[i + 1].mode] : "#fff" } as React.CSSProperties}
            className="band page-x flex items-stretch py-4 sm:py-5 lg:py-6">
            <div className="grid h-full min-h-0 w-full grid-rows-[minmax(0,1fr)_auto] gap-4 sm:gap-5 lg:grid-cols-12 lg:grid-rows-1 lg:gap-10">
              {/* The story panel: always on the left, in the section's own colour. */}
              <article className={`flex min-h-0 flex-col overflow-hidden rounded-3xl shadow-card lg:col-span-5 lg:h-full ${p.text} ${b.panel}`}>
                <FeatureSlides label={t(b.title)} className="min-h-12 flex-1"
                  images={b.images.map((img) => ({ src: img.src, alt: t(img.alt), caption: t(img.caption) }))} />
                <div className="flex shrink-0 flex-col gap-2.5 p-4 sm:gap-3 sm:p-5 xl:p-7 lg:[@media(max-height:820px)]:p-5">
                  <div className="flex flex-col gap-1 sm:gap-1.5">
                    <span className={`hidden w-fit items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider sm:inline-flex ${p.tag}`}>{t(b.label)}</span>
                    <h2 id={id} className="text-[1.4rem] font-bold leading-tight sm:text-3xl lg:text-[1.75rem] xl:text-[2rem]">{t(b.title)}</h2>
                    <p className={`hidden text-[17px] leading-relaxed sm:block lg:text-base [@media(max-height:820px)]:hidden ${p.soft}`}>{t(b.line)}</p>
                  </div>
                  <ol className="hidden grid-cols-3 gap-2 sm:grid" aria-label={fr ? "Comment ça marche" : "How it works"}>
                    {b.steps.map((step, n) => (
                      <li key={n} className={`flex flex-col items-start gap-1.5 rounded-xl p-2 sm:flex-row sm:gap-2.5 sm:p-2.5 ${p.step}`}>
                        <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold sm:size-7 sm:text-sm ${p.num}`}>{n + 1}</span>
                        <span className="text-[12.5px] font-medium leading-snug sm:text-sm [@media(max-height:820px)]:text-[13px]">{t(step)}</span>
                      </li>
                    ))}
                  </ol>
                  {/* One clear call to action, plus a quiet way to add your own. */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <Link href={showAll} className={`press group inline-flex h-12 items-center gap-3 rounded-full pl-6 pr-1.5 text-[15px] font-semibold shadow-[0_6px_18px_-6px_rgb(11_38_54/0.45)] transition-shadow hover:shadow-[0_10px_24px_-8px_rgb(11_38_54/0.55)] sm:text-base ${p.solid}`}>
                      <span>{t(b.cta)}{d.total ? <span className="ml-1.5 font-medium opacity-75 tabular-nums">{d.total}</span> : null}</span>
                      <span aria-hidden="true" className={`grid size-9 place-items-center rounded-full transition-transform duration-200 group-hover:translate-x-0.5 ${p.dot}`}>
                        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 10h11M11 5.5 15.5 10 11 14.5" /></svg>
                      </span>
                    </Link>
                    <Link href={b.actionHref} className={`hidden min-h-11 items-center gap-1.5 sm:inline-flex text-[15px] font-semibold underline-offset-4 hover:underline ${p.text}`}>
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg>
                      {t(b.action)}
                    </Link>
                  </div>
                </div>
              </article>

              {/* What's available: two rows of three, real items first, then examples. */}
              <div className="flex min-w-0 flex-col justify-center lg:col-span-7 lg:h-full">
                <CardCarousel fr={fr} label={t(b.shelf)} rows={2} sideArrows>
                  {[
                    ...(d.listings
                      ? d.listings.map((x) => <ListingCard key={x.share_code} listing={x} locale={locale} imageClassName={CARD_IMG} />)
                      : d.requests!.map((r) => <WantedCard key={r.id} r={r} fr={fr} imageClassName={CARD_IMG} />)),
                    ...DEMO[b.mode].slice(0, Math.max(0, PER_BAND - count)).map((item, n) => (
                      <DemoCard key={`demo-${n}`} item={item} mode={b.mode} href={showAll} fr={fr} imageClassName={CARD_IMG} />
                    )),
                  ]}
                </CardCarousel>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
