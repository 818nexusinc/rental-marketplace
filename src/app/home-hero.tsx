"use client";

import Link from "next/link";
import { useState } from "react";
import { SwingLine } from "./swing-line";
import type { Locale } from "@/modules/sharing/format";

export type HeroMode = "rent" | "buy" | "give";

/** One tag on the line: a real listing, or a category when that mode has no listings yet. */
export interface HeroTag {
  href: string;
  title: string;
  price: string;
  /** "/day" for rentals, shown smaller next to the price. */
  unit: string | null;
  place: string | null;
  photoUrl: string | null;
  verified: boolean;
}

type Text = { en: string; fr: string };

const MODES: Record<HeroMode, {
  label: Text; headline: Text; sub: Text; placeholder: Text; browseMode: "rent" | "buy" | "free";
  ground: string; button: string; tags: string[];
}> = {
  rent: {
    label: { en: "Rent", fr: "Louer" },
    headline: { en: "Rent the gear. Skip the store.", fr: "Louez le matériel. Évitez le magasin." },
    sub: {
      en: "Tents, drills, cameras and party gear from verified people and businesses across New Brunswick, with the full price shown before you pay.",
      fr: "Tentes, perceuses, caméras et matériel de fête offerts par des personnes et des entreprises vérifiées partout au Nouveau-Brunswick, avec le prix complet affiché avant de payer.",
    },
    placeholder: { en: "Tent, drill, projector…", fr: "Tente, perceuse, projecteur…" },
    browseMode: "rent",
    ground: "bg-rent-soft",
    button: "bg-rent text-white",
    tags: ["bg-rent text-white", "bg-buy text-ink", "bg-give text-ink", "bg-kelp text-white"],
  },
  buy: {
    label: { en: "Buy", fr: "Acheter" },
    headline: { en: "Buy it from someone nearby.", fr: "Achetez-le près de chez vous." },
    sub: {
      en: "New and used items from verified local sellers, with pickup or delivery in your town.",
      fr: "Des articles neufs et usagés de vendeurs locaux vérifiés, avec cueillette ou livraison dans votre ville.",
    },
    placeholder: { en: "Kayak, mixer, tables…", fr: "Kayak, batteur, tables…" },
    browseMode: "buy",
    ground: "bg-buy-soft",
    button: "bg-buy text-ink",
    tags: ["bg-buy text-ink", "bg-give text-ink", "bg-kelp text-white", "bg-rent text-white"],
  },
  give: {
    label: { en: "Give", fr: "Donner" },
    headline: { en: "Give it a second life.", fr: "Donnez-lui une deuxième vie." },
    sub: {
      en: "Pass on what you no longer use to a neighbour who needs it. Free, and kept out of the landfill.",
      fr: "Offrez ce dont vous ne vous servez plus à un voisin qui en a besoin. Gratuit, et hors du dépotoir.",
    },
    placeholder: { en: "Books, boxes, crib…", fr: "Livres, boîtes, lit de bébé…" },
    browseMode: "free",
    ground: "bg-give-soft",
    button: "bg-give text-ink",
    tags: ["bg-give text-ink", "bg-kelp text-white", "bg-rent text-white", "bg-buy text-ink"],
  },
};

// A sine wave tile, repeated twice so sliding it left by half loops seamlessly.
function wavePath(width: number, period: number, amp: number, base: number) {
  let d = `M0 ${base}`;
  for (let x = 0; x < width; x += period) {
    d += ` C${x + period / 3} ${base - amp} ${x + (2 * period) / 3} ${base + amp} ${x + period} ${base}`;
  }
  return d;
}
const FRONT = wavePath(2880, 360, 14, 26);
const BACK = wavePath(2880, 480, 10, 20);

const BUOY_PAINT: Record<HeroMode, { body: string; band1: string; band2: string; pill: string }> = {
  rent: { body: "var(--color-rent)", band1: "var(--color-give)", band2: "var(--color-buy)", pill: "bg-rent text-white" },
  buy: { body: "var(--color-buy)", band1: "var(--color-rent)", band2: "var(--color-give)", pill: "bg-buy text-ink" },
  give: { body: "var(--color-give)", band1: "var(--color-kelp)", band2: "var(--color-rent)", pill: "bg-give text-ink" },
};

function Buoy({ mode }: { mode: HeroMode }) {
  const p = BUOY_PAINT[mode];
  return (
    <svg viewBox="0 0 40 60" className="h-14 w-10" aria-hidden="true">
      <rect x="17" y="0" width="6" height="10" rx="2" fill="var(--color-ink)" />
      <rect x="4" y="7" width="32" height="48" rx="16" fill={p.body} stroke="var(--color-ink)" strokeWidth="2.5" />
      <rect x="5.3" y="22" width="29.4" height="7" fill={p.band1} />
      <rect x="5.3" y="29" width="29.4" height="7" fill={p.band2} />
      <ellipse cx="14" cy="16" rx="3" ry="5" fill="#fff" opacity=".45" />
    </svg>
  );
}

export function HomeHero({ locale, tags, cities }: { locale: Locale; tags: Record<HeroMode, HeroTag[]>; cities: string[] }) {
  const [mode, setMode] = useState<HeroMode>("rent");
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const m = MODES[mode];

  return (
    <section className={`relative overflow-hidden transition-colors duration-700 ${m.ground}`}>
      <div className="mx-auto grid w-full max-w-6xl items-start gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[1fr_1.12fr] lg:gap-10 lg:pt-12">
        <div className="order-2 flex flex-col gap-6 lg:order-1 lg:pt-6">
          <div className="flex items-end justify-between gap-4">
            <div role="group" aria-label={fr ? "Que voulez-vous faire?" : "What do you want to do?"} className="flex items-end gap-2 sm:gap-4">
              {(Object.keys(MODES) as HeroMode[]).map((key, i) => {
                const on = mode === key;
                return (
                  <button key={key} type="button" aria-pressed={on} onClick={() => setMode(key)}
                    className="group flex min-w-16 flex-col items-center gap-1 rounded-2xl px-1 pb-1">
                    <span className={`transition-transform duration-300 ${on ? "-translate-y-2.5 scale-110" : "group-hover:-translate-y-1"}`}>
                      <span className={`block ${on ? "" : "bob"}`} style={{ animationDelay: `${-i * 0.9}s` }}><Buoy mode={key} /></span>
                    </span>
                    <span className={`rounded-full border-2 border-ink px-3.5 py-1 text-base font-bold transition-colors duration-300 ${on ? BUOY_PAINT[key].pill : "bg-white text-ink"}`}>
                      {t(MODES[key].label)}
                    </span>
                  </button>
                );
              })}
            </div>
            <span aria-hidden="true"
              className="sticker hand hidden h-24 w-24 shrink-0 -rotate-8 items-center justify-center rounded-full border-2 border-dashed border-ink bg-white p-2 text-center text-[15px] font-bold leading-tight text-ink shadow-ink-sm sm:flex">
              {fr ? "Fait au N.-B." : "Made in N.B."}
            </span>
          </div>

          <h1 key={`h-${mode}`} className="max-w-[13ch] animate-rise text-[clamp(2.4rem,6vw,4.5rem)] font-extrabold leading-[1.02] text-ink">
            {t(m.headline)}
          </h1>
          <p key={`p-${mode}`} className="max-w-xl animate-rise text-lg leading-relaxed text-zinc-700 [animation-delay:80ms] sm:text-xl">
            {t(m.sub)}
          </p>

          {mode === "give" ? (
            <div className="flex flex-wrap gap-3">
              <Link href="/give" className="press inline-flex min-h-13 items-center rounded-full border-2 border-ink bg-give px-6 text-lg font-bold text-ink shadow-ink">
                {fr ? "Donner un article" : "Give something away"}
              </Link>
              <Link href={`/browse?mode=free${fr ? "&lang=fr" : ""}`}
                className="press inline-flex min-h-13 items-center rounded-full border-2 border-ink bg-white px-6 text-lg font-bold text-ink">
                {fr ? "Voir les articles gratuits" : "See free items"}
              </Link>
            </div>
          ) : (
            <form action="/browse" method="get" role="search"
              className="flex max-w-2xl flex-wrap gap-2 rounded-3xl border-2 border-ink bg-white p-2 shadow-ink">
              <input type="hidden" name="mode" value={m.browseMode} />
              {fr ? <input type="hidden" name="lang" value="fr" /> : null}
              <label htmlFor="home-q" className="sr-only">{fr ? "Rechercher des articles" : "Search items"}</label>
              <input id="home-q" name="q" type="search" placeholder={t(m.placeholder)}
                className="min-h-13 min-w-0 flex-[2_1_200px] rounded-2xl bg-fog px-4 text-lg text-ink placeholder:text-zinc-500" />
              <label htmlFor="home-city" className="sr-only">{fr ? "Ville" : "Town or city"}</label>
              <select id="home-city" name="city" defaultValue=""
                className="min-h-13 min-w-0 flex-[1_1_150px] rounded-2xl bg-fog px-3 text-base text-ink">
                <option value="">{fr ? "Tout le Nouveau-Brunswick" : "All of New Brunswick"}</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button type="submit" className={`press min-h-13 flex-[1_0_auto] rounded-2xl border-2 border-ink px-6 text-lg font-bold sm:flex-none ${m.button}`}>
                {fr ? "Rechercher" : "Search"}
              </button>
            </form>
          )}
        </div>

        <div className="order-1 lg:order-2">
          <SwingLine key={mode} tags={tags[mode]} tones={m.tags}
            label={fr ? "Articles à découvrir" : "Items to discover"}
            hint={fr ? "allez, faites-les balancer" : "go on, give them a swing"} />
        </div>
      </div>

      {/* The tide: two waves drifting at different speeds into the page below. */}
      <div aria-hidden="true" className="relative mt-10 h-12 overflow-hidden">
        <svg viewBox="0 0 2880 48" preserveAspectRatio="none" className="wave-drift-slow absolute left-0 top-0 h-full w-[200%]">
          <path d={`${BACK} V48 H0 Z`} fill="#ffffff" opacity=".55" />
        </svg>
        <svg viewBox="0 0 2880 48" preserveAspectRatio="none" className="wave-drift absolute left-0 top-0 h-full w-[200%]">
          <path d={`${FRONT} V48 H0 Z`} fill="var(--color-zinc-50)" />
          <path d={FRONT} fill="none" stroke="var(--color-ink)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </section>
  );
}
