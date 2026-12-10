"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

export interface HeroWay {
  mode: "rent" | "buy" | "free";
  word: string;
  label: string;
  title: string;
  line: string;
  cta: string;
  img: string;
  alt: string;
  href: string;
}

const KIND = {
  rent: { text: "text-rent", bg: "bg-rent", soft: "bg-rent-soft", ring: "ring-rent", mark: "mark-rent" },
  buy: { text: "text-buy", bg: "bg-buy", soft: "bg-buy-soft", ring: "ring-buy", mark: "mark-buy" },
  free: { text: "text-give", bg: "bg-give", soft: "bg-give-soft", ring: "ring-give", mark: "mark-give" },
} as const;

const SECONDS = 5;
const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * The hero takes turns showing renting, buying and giving away: the matching word lights up
 * in its colour, its photo widens and a bar fills while it's on. Pointing at or tabbing to a
 * photo picks it and pauses the turns; reduced motion keeps everything still.
 */
export function HeroCycle({ ways, lead, after, sub, fr }: { ways: HeroWay[]; lead: string; after: string; sub: string; fr: boolean }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => false);

  useEffect(() => {
    if (paused || still) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % ways.length), SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [active, paused, still, ways.length]);

  const now = ways[active];
  const k = KIND[now.mode];

  return (
    <div className="relative isolate">
      <div aria-hidden="true" className={`absolute inset-x-0 -top-12 -z-10 h-[78%] rounded-b-[40px] transition-colors duration-700 ${k.soft}`} />
      <div className="mx-auto w-full max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <h1 id="hero" className="max-w-4xl text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
          {lead}{" "}
          {ways.map((w, i) => (
            <span key={w.mode}>
              <span className={`relative inline-block transition-colors duration-500 ${i === active ? KIND[w.mode].text : "text-ink"}`}>
                {w.word}
                <span aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-1 h-[5px] origin-left rounded-full transition-transform duration-500 ${KIND[w.mode].bg} ${i === active ? "scale-x-100" : "scale-x-0"}`} />
              </span>
              {i < ways.length - 2 ? ", " : i === ways.length - 2 ? (fr ? " ou " : " or ") : ""}
            </span>
          ))}
          {after}
        </h1>
        <p className="mt-4 min-h-[3.5rem] max-w-2xl text-lg text-zinc-700 sm:min-h-0" aria-live="polite">
          <span key={now.mode} className="enter inline-block">{now.line}</span>
        </p>
        <p className="mt-1 max-w-2xl text-zinc-600">{sub}</p>

        <ul className="mt-8 flex flex-col gap-3 md:h-[340px] md:flex-row md:gap-4"
          onMouseLeave={() => setPaused(false)}>
          {ways.map((w, i) => {
            const on = i === active;
            const c = KIND[w.mode];
            return (
              <li key={w.mode}
                className={`transition-[flex-grow] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] md:min-w-0 ${on ? "md:grow-[1.9]" : "md:grow"} md:basis-0`}>
                <Link href={w.href}
                  onMouseEnter={() => { setActive(i); setPaused(true); }}
                  onFocus={() => { setActive(i); setPaused(true); }}
                  onBlur={() => setPaused(false)}
                  className={`group relative isolate flex h-44 flex-col justify-end overflow-hidden rounded-2xl bg-ink p-5 text-white ring-offset-2 transition-shadow sm:h-56 md:h-full sm:p-6 ${on ? `ring-4 ${c.ring}` : ""}`}>
                  <Image src={w.img} alt={w.alt} fill priority={i === 0} sizes="(min-width: 768px) 50vw, 100vw"
                    className={`-z-10 object-cover transition-transform duration-[1.6s] ease-out ${on ? "scale-[1.04]" : "scale-100"}`} />
                  <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent from-30% to-black/75" />
                  <span className={`inline-flex items-center gap-2 self-start rounded-md bg-white px-2.5 py-1 text-sm font-bold ${c.text}`}>
                    <span className={`mark ${c.mark}`} aria-hidden="true" />{w.label}
                  </span>
                  <span className="mt-3 text-xl font-bold leading-tight sm:text-2xl">{w.title}</span>
                  <span className={`mt-4 items-center gap-2 self-start rounded-lg px-4 py-2.5 text-[15px] font-semibold transition-colors duration-500 ${on ? `${c.bg} text-white` : "bg-white text-ink"} hidden sm:inline-flex`}>
                    {w.cta}
                    <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>
                  </span>
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                    {on && !still ? (
                      <span key={`${active}-${paused}`} className={`hero-progress block h-full ${c.bg}`}
                        style={{ animationDuration: `${SECONDS}s`, animationPlayState: paused ? "paused" : "running" }} />
                    ) : on ? <span className={`block h-full w-full ${c.bg}`} /> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
