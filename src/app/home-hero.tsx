"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/modules/sharing/format";

export type HeroMode = "rent" | "buy" | "give";

/** One tag on the line: a real listing, or a category when that mode has no listings yet. */
export interface HeroTag {
  href: string;
  title: string;
  price: string;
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

export function HomeHero({ locale, tags, cities }: { locale: Locale; tags: Record<HeroMode, HeroTag[]>; cities: string[] }) {
  const [mode, setMode] = useState<HeroMode>("rent");
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const m = MODES[mode];

  return (
    <section className={`relative overflow-hidden border-b-2 border-ink transition-colors duration-500 ${m.ground}`}>
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pt-14 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-7">
          <div role="group" aria-label={fr ? "Que voulez-vous faire?" : "What do you want to do?"}
            className="inline-flex self-start rounded-full border-2 border-ink bg-white p-1">
            {(Object.keys(MODES) as HeroMode[]).map((key) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}
                className={`min-h-11 rounded-full px-5 font-bold transition-colors duration-300 sm:px-6 ${mode === key ? MODES[key].button : "text-ink hover:bg-fog"}`}>
                {t(MODES[key].label)}
              </button>
            ))}
          </div>

          <h1 key={`h-${mode}`} className="max-w-[13ch] animate-rise text-[clamp(2.5rem,6.2vw,4.6rem)] font-extrabold leading-[1.02] text-ink">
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

        <div className="relative" role="group" aria-label={fr ? "Articles à découvrir" : "Items to discover"}>
          <svg viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 top-0 h-14 w-full">
            <path d="M0 6 Q300 72 600 6" stroke="var(--color-ink)" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
          <ul key={mode} className="relative grid grid-cols-2 gap-x-5 gap-y-10 pt-16">
            {tags[mode].slice(0, 4).map((tag, i) => (
              <li key={tag.href + i} className={`hanging-tag ${i === 1 ? "mt-8 [--string:72px]" : i > 1 ? "[--string:48px]" : ""}`}
                style={{ animationDelay: `${-i * 1.3}s, ${i * 90}ms` }}>
                <Link href={tag.href}
                  className={`flex h-full flex-col gap-2 rounded-[22px] border-2 border-ink p-4 pt-8 ${m.tags[i % 4]}`}>
                  <span aria-hidden="true" className="absolute left-[calc(50%-8px)] top-2.5 h-3.5 w-3.5 rounded-full border-2 border-ink bg-white" />
                  {tag.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized
                    <img src={tag.photoUrl} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-xl border-2 border-ink object-cover" />
                  ) : null}
                  <span className="font-display text-xl font-bold sm:text-2xl">{tag.price}</span>
                  <span className="line-clamp-2 font-bold leading-snug">{tag.title}</span>
                  {tag.place ? <span className="text-sm">{tag.place}</span> : null}
                  {tag.verified ? (
                    <span className="inline-flex items-center gap-1 self-start rounded-full bg-white px-2 py-0.5 text-xs font-bold text-kelp">
                      <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true"><path d="M2 7.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
                      {fr ? "Vérifié" : "Verified"}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
