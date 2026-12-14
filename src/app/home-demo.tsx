import Link from "next/link";
import { FitImage } from "@/components/fit-image";

/**
 * Example cards for the home page bands, shown after real listings until each band has twelve.
 * They are labelled "Example" on the card, link to the section's browse page (never to a fake
 * listing), and are not stored anywhere: no order can be placed on them.
 */
type T = { en: string; fr: string };
export interface DemoItem { img: string; title: T; price?: number; unit?: "day"; town: string; note?: T }

const d = (img: string, en: string, fr: string, town: string, price?: number, note?: T): DemoItem =>
  ({ img: `/images/demo/${img}.webp`, title: { en, fr }, town, price, note });

export const DEMO: Record<"rent" | "buy" | "free" | "want", DemoItem[]> = {
  rent: [
    d("drill", "Cordless drill with 2 batteries", "Perceuse sans fil, 2 batteries", "Moncton", 18),
    d("dslr", "DSLR camera with 50mm lens", "Appareil reflex et objectif 50 mm", "Dieppe", 45),
    d("road-bike", "Road bike, 56 cm frame", "Vélo de route, cadre 56 cm", "Riverview", 30),
    d("campfire-kit", "Camping kit for four", "Trousse de camping pour quatre", "Shediac", 55),
    d("coffee-station", "Coffee station for events", "Station café pour événements", "Moncton", 40),
    d("power-tools", "Power tool kit, 6 pieces", "Ensemble d'outils électriques, 6 pièces", "Fredericton", 35),
    d("camera-kit", "Camera body with two lenses", "Boîtier avec deux objectifs", "Saint John", 60),
    d("smart-tv", "65-inch TV for a movie night", "Téléviseur 65 po pour une soirée cinéma", "Dieppe", 50),
    d("city-bike", "Single-speed city bike", "Vélo urbain à une vitesse", "Moncton", 20),
    d("hand-tools", "Hand tool set in a case", "Coffre d'outils à main", "Sackville", 12),
    d("film-camera", "Film camera, fully working", "Appareil argentique en état de marche", "Fredericton", 25),
    d("blender", "High-power blender", "Mélangeur puissant", "Riverview", 10),
  ].map((x) => ({ ...x, unit: "day" as const })),
  buy: [
    d("sofa", "Three-seat sofa, light grey", "Canapé trois places gris pâle", "Moncton", 350),
    d("headphones", "Over-ear headphones", "Casque d'écoute circum-auriculaire", "Dieppe", 60),
    d("lounge-chair", "Lounge chair, white shell", "Fauteuil coque blanche", "Riverview", 120),
    d("laptop", "13-inch laptop, 16 GB", "Portable 13 po, 16 Go", "Saint John", 640),
    d("sneakers", "Canvas sneakers, size 10", "Espadrilles en toile, pointure 10", "Moncton", 35),
    d("dresser", "Six-drawer white dresser", "Commode blanche six tiroirs", "Shediac", 180),
    d("smartwatch", "Minimal white smartwatch", "Montre intelligente blanche", "Fredericton", 90),
    d("tufted-chair", "Tufted accent chair", "Fauteuil d'appoint capitonné", "Dieppe", 140),
    d("phone", "Smartphone, 128 GB, unlocked", "Téléphone 128 Go, déverrouillé", "Moncton", 420),
    d("stool", "Wooden kitchen stool", "Tabouret de cuisine en bois", "Riverview", 25),
    d("bed", "Queen bed frame with headboard", "Lit queen avec tête de lit", "Saint John", 260),
    d("brogues", "Leather brogues, size 9", "Richelieus en cuir, pointure 9", "Moncton", 55),
  ],
  free: [
    d("succulent", "Potted succulent", "Plante grasse en pot", "Moncton"),
    d("books", "Shelf of novels, about 40", "Une tablette de romans, environ 40", "Dieppe"),
    d("toys", "Box of toddler toys", "Boîte de jouets pour tout-petits", "Riverview"),
    d("keyboard", "Wireless keyboard", "Clavier sans fil", "Moncton"),
    d("cactus", "Small cactus in a terracotta pot", "Petit cactus en pot de terre cuite", "Shediac"),
    d("tote", "Canvas tote bags, set of 5", "Sacs fourre-tout en toile, lot de 5", "Fredericton"),
    d("business-books", "Business and startup books", "Livres d'affaires et de démarrage", "Moncton"),
    d("running-shoe", "Running shoes, size 8, barely worn", "Chaussures de course, pointure 8, presque neuves", "Saint John"),
    d("stool", "Spare step stool", "Escabeau en surplus", "Dieppe"),
    d("blender", "Old blender, still works", "Vieux mélangeur, fonctionne encore", "Riverview"),
    d("hand-tools", "Mixed hand tools", "Outils à main variés", "Sackville"),
    d("headphones", "Wired headphones", "Casque filaire", "Moncton"),
  ],
  want: [
    d("road-bike", "Bike for the summer", "Vélo pour l'été", "Moncton", 150, { en: "Rent or buy", fr: "Louer ou acheter" }),
    d("drill", "Hammer drill for one weekend", "Perceuse à percussion pour une fin de semaine", "Dieppe", 40, { en: "Rent", fr: "Louer" }),
    d("smartwatch-black", "Fitness watch", "Montre de sport", "Riverview", 100, { en: "Buy", fr: "Acheter" }),
    d("toys", "Toys for a playgroup", "Jouets pour un groupe de jeu", "Shediac", undefined, { en: "Free", fr: "Gratuit" }),
    d("campfire-kit", "Camping gear for a long weekend", "Équipement de camping pour une longue fin de semaine", "Fredericton", 80, { en: "Rent", fr: "Louer" }),
    d("dresser", "Dresser for a kid's room", "Commode pour une chambre d'enfant", "Moncton", 120, { en: "Buy or free", fr: "Acheter ou gratuit" }),
    d("smart-tv", "TV for a community hall", "Téléviseur pour une salle communautaire", "Saint John", undefined, { en: "Rent or free", fr: "Louer ou gratuit" }),
    d("dslr", "Camera for a wedding", "Appareil photo pour un mariage", "Dieppe", 90, { en: "Rent", fr: "Louer" }),
    d("phone-2", "Spare phone for a teen", "Téléphone d'appoint pour un ado", "Moncton", 150, { en: "Buy", fr: "Acheter" }),
    d("coffee-station", "Coffee makers for a fundraiser", "Cafetières pour une levée de fonds", "Riverview", undefined, { en: "Rent or free", fr: "Louer ou gratuit" }),
    d("watch", "Classic wristwatch", "Montre classique", "Sackville", 80, { en: "Buy", fr: "Acheter" }),
    d("sofa", "Couch for a first apartment", "Canapé pour un premier appartement", "Moncton", 200, { en: "Buy or free", fr: "Acheter ou gratuit" }),
  ],
};

const KIND = {
  rent: { text: "text-rent", mark: "mark-rent", en: "For rent", fr: "À louer" },
  buy: { text: "text-buy", mark: "mark-buy", en: "For sale", fr: "À vendre" },
  free: { text: "text-give", mark: "mark-give", en: "Free", fr: "Gratuit" },
  want: { text: "text-want", mark: "", en: "Wanted", fr: "Recherché" },
} as const;

/** A card that looks like a listing but says "Example" and leads to the section's real listings. */
export function DemoCard({ item, mode, href, fr, imageClassName = "aspect-square w-full" }: { item: DemoItem; mode: keyof typeof DEMO; href: string; fr: boolean; imageClassName?: string }) {
  const k = KIND[mode];
  const cad = (n: number) => (fr ? `${n} $` : `$${n}`);
  const title = fr ? item.title.fr : item.title.en;
  return (
    <Link href={href} className="group flex h-full min-w-0 flex-col rounded-xl"
      aria-label={`${fr ? "Exemple" : "Example"}: ${title}. ${fr ? "Voir les vraies annonces" : "See real listings"}`}>
      <div className="relative overflow-hidden rounded-xl">
        <FitImage src={item.img} alt="" className={imageClassName} imgClassName="transition-transform duration-500 group-hover:scale-[1.04]" />
        <span className={`absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-xs font-bold shadow-ink-sm ${k.text}`}>
          {k.mark ? <span className={`mark ${k.mark}`} aria-hidden="true" /> : <span aria-hidden="true" className="size-2 rounded-full bg-want" />}
          {fr ? k.fr : k.en}
        </span>
        <span className="absolute right-2.5 top-2.5 rounded-md bg-ink/80 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-white">{fr ? "Exemple" : "Example"}</span>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 pt-3">
        <span title={title} className="truncate text-[15px] font-semibold text-ink group-hover:underline">{title}</span>
        <span className="truncate text-sm text-zinc-600">{mode === "want" ? (fr ? "Recherché à " : "Wanted in ") : ""}{item.town}</span>
        <span className="mt-1 text-base font-bold text-ink">
          {mode === "want" ? (
            <>{item.note ? (fr ? item.note.fr : item.note.en) : null}{item.price != null ? <span className="text-sm font-normal text-zinc-600">{fr ? ` · budget ${cad(item.price)}` : ` · budget ${cad(item.price)}`}</span> : null}</>
          ) : mode === "free" ? (fr ? "Gratuit" : "Free") : (
            <>{cad(item.price!)}{item.unit === "day" ? <span className="text-sm font-normal text-zinc-600">{fr ? " / jour" : " / day"}</span> : null}</>
          )}
        </span>
      </div>
    </Link>
  );
}

/** Categories with a photo in public/images (cat-<slug>.webp). */
const CATEGORY_PHOTOS = new Set([
  "tools-diy", "camping-outdoor", "photo-video", "audio-dj-lighting", "party-event", "sports-fitness", "furniture", "baby-kids",
  "home-garden", "electronics", "fashion-accessories", "cleaning", "kitchen-catering", "moving-handling", "arts-crafts", "education-training",
]);

/**
 * A real "wanted" request shaped like the listing cards (picture, one-line title, town, what they
 * want), so the band's rows line up. The picture is the category's photo, never the asker's.
 */
export function WantedCard({ r, fr, imageClassName = "aspect-square w-full" }: {
  r: { id: string; title: string; city: string; wants: string[]; budget_cents: number | null; category_slug: string | null };
  fr: boolean; imageClassName?: string;
}) {
  const WANT: Record<string, [string, string]> = { rent: ["Rent", "Louer"], buy: ["Buy", "Acheter"], free: ["Free", "Gratuit"] };
  const wants = r.wants.map((w) => (WANT[w] ?? [w, w])[fr ? 1 : 0]).join(fr ? " ou " : " or ");
  const img = r.category_slug && CATEGORY_PHOTOS.has(r.category_slug) ? `/images/cat-${r.category_slug}.webp` : null;
  const cad = (c: number) => (fr ? `${Math.round(c / 100)} $` : `$${Math.round(c / 100)}`);
  return (
    <Link href={`/requests/${r.id}${fr ? "?lang=fr" : ""}`} className="group flex h-full min-w-0 flex-col rounded-xl">
      <div className="relative overflow-hidden rounded-xl">
        {img ? <FitImage src={img} alt="" className={imageClassName} imgClassName="transition-transform duration-500 group-hover:scale-[1.04]" /> : (
          <div aria-hidden="true" className={`grid place-items-center bg-want-soft text-want ${imageClassName}`}>
            <svg viewBox="0 0 48 48" className="size-14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="21" cy="21" r="12" /><path d="m30 30 9 9" /><path d="M21 15v12M15 21h12" /></svg>
          </div>
        )}
        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-xs font-bold text-want shadow-ink-sm">
          <span aria-hidden="true" className="size-2 rounded-full bg-want" />{fr ? "Recherché" : "Wanted"}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 pt-3">
        <span title={r.title} className="truncate text-[15px] font-semibold text-ink group-hover:underline">{r.title}</span>
        <span className="truncate text-sm text-zinc-600">{fr ? "Recherché à " : "Wanted in "}{r.city}</span>
        <span className="mt-1 truncate text-base font-bold text-ink">{wants}{r.budget_cents != null ? <span className="text-sm font-normal text-zinc-600"> · budget {cad(r.budget_cents)}</span> : null}</span>
      </div>
    </Link>
  );
}
