"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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

const THEME = { rent: "theme-rent", buy: "theme-buy", free: "theme-give" } as const;
/** Where each photo's subject sits, so narrow screens crop toward it rather than the middle. */
const FOCUS = { rent: "object-[66%_60%]", buy: "object-[66%_45%]", free: "object-[88%_50%] sm:object-[60%_50%]" } as const;
const WASH = {
  rent: { grade: "bg-rent", glow: "from-rent-dark/80 via-rent/20" },
  buy: { grade: "bg-buy", glow: "from-buy-dark/80 via-buy/20" },
  free: { grade: "bg-give", glow: "from-give-dark/80 via-give/20" },
} as const;

const SECONDS = 7;
const SWIPE = 48; // px of sideways travel that counts as a swipe
const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * One full-width photo, one headline, three words. Choosing a word opens the next photo as a
 * circle that grows out of that word (or out of wherever a swipe ended), while the headline
 * rises in word by word. A hairline over the active word fills while it is on show. It keeps
 * turning under the pointer; back, pause/play and forward buttons give control. Reduced motion
 * starts it paused (play still works).
 */
export function HeroCycle({ ways, fr, headline }: { ways: HeroWay[]; fr: boolean; headline: string }) {
  const [active, setActive] = useState(0);
  const [below, setBelow] = useState<number | null>(null); // the photo the new one opens over
  const [origin, setOrigin] = useState({ x: "50%", y: "100%" });
  const [playing, setPlaying] = useState<boolean | null>(null); // null: the default for this device
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => false);
  const running = playing ?? !still;
  const stage = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  /** Open way `i`, growing its photo out of a point on the stage (defaults to its word). */
  const go = (i: number, point?: { x: number; y: number }) => {
    const next = (i + ways.length) % ways.length;
    if (next === active) return;
    const box = stage.current?.getBoundingClientRect();
    const tab = tabs.current[next]?.getBoundingClientRect();
    if (box) {
      const p = point ?? (tab ? { x: tab.left + tab.width / 2, y: tab.top + tab.height / 2 } : { x: box.left + box.width / 2, y: box.bottom });
      setOrigin({ x: `${p.x - box.left}px`, y: `${p.y - box.top}px` });
    }
    setBelow(active);
    setActive(next);
  };
  const goRef = useRef(go);
  useEffect(() => { goRef.current = go; });

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => goRef.current(active + 1), SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [active, running]);

  const choose = (i: number, point?: { x: number; y: number }) => go(i, point);
  const now = ways[active];

  return (
    <div
      ref={stage}
      className={`relative isolate h-full min-h-[22rem] w-full flex-1 touch-pan-y overflow-hidden bg-ink text-white select-none ${THEME[now.mode]}`}
      style={{ "--ox": origin.x, "--oy": origin.y } as React.CSSProperties}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = (active + step + ways.length) % ways.length;
        choose(next);
        tabs.current[next]?.focus();
      }}
      onPointerDown={(e) => { swipeStart.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const s = swipeStart.current;
        swipeStart.current = null;
        if (!s || e.pointerType === "mouse") return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(e.clientY - s.y)) choose(active + (dx < 0 ? 1 : -1), { x: e.clientX, y: e.clientY });
      }}
    >
      {/* Photos: the open one sits on top and grows out of the origin; the one it replaces waits underneath. */}
      {ways.map((w, i) => {
        const on = i === active;
        const under = i === below;
        return (
          <div key={w.mode} aria-hidden={!on}
            className={`absolute inset-0 ${on ? "z-[-1]" : under ? "z-[-2]" : "invisible z-[-3]"} ${on && below !== null ? "hero-iris" : ""}`}
            onAnimationEnd={(e) => { if (on && e.animationName === "hero-iris") setBelow(null); }}>
            <Image src={w.img} alt={on ? w.alt : ""} fill priority={i === 0} sizes="100vw"
              className={`object-cover ${FOCUS[w.mode]} ${on ? "hero-drift" : ""}`} />
            {/* Each photo carries its own colour: a soft grade over the whole picture, deepening
                to the full colour behind the headline. It travels with the photo in the reveal. */}
            <span aria-hidden="true" className={`absolute inset-0 mix-blend-soft-light opacity-70 ${WASH[w.mode].grade}`} />
            <span aria-hidden="true" className={`absolute inset-0 bg-gradient-to-tr via-transparent to-transparent ${WASH[w.mode].glow}`} />
          </div>
        );
      })}
      <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.6),rgb(0_0_0/0.15)_45%,rgb(0_0_0/0))]" />

      <div className="page-x relative flex h-full flex-col justify-end">
        <div id="hero-panel" role="tabpanel" aria-labelledby={`hero-tab-${now.mode}`} className="max-w-3xl pb-10 sm:pb-14">
          {/* The page's one stable, keyword-rich heading; the slide titles below are catchy subheads. */}
          <h1 id="home-title" className="mb-4 inline-flex max-w-full rounded-full bg-black/30 px-3.5 py-1.5 text-sm font-semibold tracking-wide text-white backdrop-blur-sm sm:mb-5 sm:text-base">{headline}</h1>
          {/* Each word rises out of its own line, one after another. */}
          <h2 id="hero" key={now.mode} aria-label={now.title}
            className="text-[40px] leading-[1.04] font-bold tracking-tight sm:text-[68px] lg:text-[84px]">
            {now.title.split(" ").map((word, n) => (
              <span key={n} aria-hidden="true" className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <span className="hero-rise inline-block" style={{ animationDelay: `${180 + n * 70}ms` }}>{word}&nbsp;</span>
              </span>
            ))}
          </h2>
          <p key={`${now.mode}-line`} className="enter mt-4 max-w-xl text-lg text-white/85 [animation-delay:450ms] sm:text-xl">{now.line}</p>
          <Link key={`${now.mode}-cta`} href={now.href} draggable={false}
            className="enter press group mt-8 inline-flex min-h-13 items-center gap-3 rounded-full bg-white pr-2 pl-6 text-[17px] font-semibold text-ink [animation-delay:550ms] hover:bg-white/90">
            {now.cta}
            <span className="grid h-9 w-9 place-items-center rounded-full bg-accent text-white transition-transform duration-300 group-hover:translate-x-0.5">
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>
            </span>
          </Link>
        </div>

        {/* Back, pause/play, forward. */}
        <div className="mb-4 flex items-center justify-end gap-2 sm:mb-5" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          <HeroButton label={fr ? "Précédent" : "Previous"} onClick={() => choose(active - 1)}>
            <path d="M12.5 4.5 7 10l5.5 5.5" />
          </HeroButton>
          <HeroButton label={running ? (fr ? "Mettre en pause" : "Pause") : (fr ? "Lecture" : "Play")} pressed={!running} onClick={() => setPlaying(!running)}>
            {running ? <><path d="M7.5 5v10" /><path d="M12.5 5v10" /></> : <path d="M7 4.8v10.4L15.5 10z" fill="currentColor" />}
          </HeroButton>
          <HeroButton label={fr ? "Suivant" : "Next"} onClick={() => choose(active + 1)}>
            <path d="M7.5 4.5 13 10l-5.5 5.5" />
          </HeroButton>
        </div>

        {/* Three words on a hairline. The hairline over the open word fills while it is on show. */}
        <div role="tablist" aria-label={fr ? "Façons d'échanger" : "Ways to trade"} className="grid grid-cols-3 border-t border-white/20">
          {ways.map((w, i) => {
            const on = i === active;
            return (
              <button key={w.mode} ref={(el) => { tabs.current[i] = el; }} id={`hero-tab-${w.mode}`}
                type="button" role="tab" aria-selected={on} aria-controls="hero-panel" tabIndex={on ? 0 : -1}
                onClick={() => choose(i)}
                className={`relative -mt-px py-5 text-left text-[15px] font-semibold transition-colors duration-500 sm:py-7 sm:text-xl ${on ? "text-white" : "text-white/45 hover:text-white/80"}`}>
                <span aria-hidden="true" className="absolute -top-px left-0 h-[2px] w-full overflow-hidden">
                  <span key={on ? `${active}-${running}` : "off"}
                    className={`block h-full bg-white ${on ? (running ? "hero-progress" : "w-full") : "w-0"}`}
                    style={on && running ? { animationDuration: `${SECONDS}s` } : undefined} />
                </span>
                {w.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function HeroButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}
      className="press grid h-11 w-11 place-items-center rounded-full border border-white/35 bg-black/25 text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  );
}
