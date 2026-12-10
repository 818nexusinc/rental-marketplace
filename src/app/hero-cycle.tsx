"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

export interface HeroWay {
  mode: "rent" | "buy" | "free";
  label: string;
  title: string;
  line: string;
  cta: string;
  img: string;
  alt: string;
  href: string;
}

const KIND = {
  rent: { theme: "theme-rent", tint: "from-rent/70" },
  buy: { theme: "theme-buy", tint: "from-buy/70" },
  free: { theme: "theme-give", tint: "from-give/70" },
} as const;

const SECONDS = 6;
const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * A big photo stage that takes turns showing renting, buying and giving away. Each turn
 * cross-fades the photo, recolours the stage and swaps a short headline. The tabs pick one
 * directly and stop the turns; hovering pauses them; reduced motion keeps everything still.
 */
export function HeroCycle({ ways, fr }: { ways: HeroWay[]; fr: boolean }) {
  const [active, setActive] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [hover, setHover] = useState(false);
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => false);
  const running = !stopped && !hover && !still;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % ways.length), SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [active, running, ways.length]);

  const now = ways[active];

  return (
    <div className={`mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8 ${KIND[now.mode].theme}`}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="relative isolate flex min-h-[520px] flex-col justify-end overflow-hidden rounded-3xl bg-ink p-6 text-white sm:min-h-[600px] sm:p-10 lg:min-h-[640px] lg:p-14">
        {ways.map((w, i) => (
          <Image key={w.mode} src={w.img} alt={i === active ? w.alt : ""} fill priority={i === 0} sizes="(min-width: 1280px) 1250px, 100vw"
            className={`-z-20 object-cover transition-[opacity,transform] duration-[1.2s] ease-out ${i === active ? "scale-100 opacity-100" : "scale-[1.06] opacity-0"}`} />
        ))}
        {/* Darken for legible text, then wash the bottom left in the use case's colour. */}
        <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
        <span aria-hidden="true" className={`absolute inset-0 -z-10 bg-gradient-to-tr ${KIND[now.mode].tint} via-transparent to-transparent transition-colors duration-700`} />

        <div role="tablist" aria-label={fr ? "Façons d'échanger" : "Ways to trade"} className="flex flex-wrap gap-2">
          {ways.map((w, i) => {
            const on = i === active;
            return (
              <button key={w.mode} type="button" role="tab" aria-selected={on} aria-controls="hero-panel"
                onClick={() => { setActive(i); setStopped(true); }}
                className={`${KIND[w.mode].theme} relative inline-flex min-h-11 items-center overflow-hidden rounded-full px-5 text-[15px] font-semibold transition-colors duration-300 ${on ? "bg-accent text-white" : "bg-white/15 text-white backdrop-blur hover:bg-white/25"}`}>
                {w.label}
                {on && running ? (
                  <span key={active} aria-hidden="true" className="hero-progress absolute bottom-0 left-0 h-[3px] bg-white/70"
                    style={{ animationDuration: `${SECONDS}s` }} />
                ) : null}
              </button>
            );
          })}
        </div>

        <div id="hero-panel" role="tabpanel" aria-live={running ? "off" : "polite"} className="mt-6 max-w-3xl">
          <h1 id="hero" key={now.mode} className="enter text-[44px] font-bold leading-[1.02] tracking-tight sm:text-[68px] lg:text-[80px]">
            {now.title}
          </h1>
          <p key={`${now.mode}-line`} className="enter mt-4 max-w-xl text-lg text-white/90 sm:text-xl">{now.line}</p>
          <Link href={now.href}
            className="press group mt-8 inline-flex min-h-14 items-center gap-3 rounded-xl bg-accent px-7 text-lg font-semibold text-white shadow-lg transition-colors hover:bg-accent-dark">
            {now.cta}
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>
          </Link>
        </div>
      </div>
    </div>
  );
}
