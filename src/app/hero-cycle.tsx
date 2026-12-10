"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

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
  rent: { theme: "theme-rent", mark: "mark-rent", wash: "bg-rent/45" },
  buy: { theme: "theme-buy", mark: "mark-buy", wash: "bg-buy/45" },
  free: { theme: "theme-give", mark: "mark-give", wash: "bg-give/45" },
} as const;

const SECONDS = 7;
const SWIPE = 48; // px of horizontal travel that counts as a swipe
const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const Arrow = ({ className = "h-5 w-5" }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>
);

/**
 * "Three doors": a full-width stage split into one panel per way to trade. The open panel is a
 * wide window onto its photo with the headline and call to action; the other two fold into
 * narrow doors that show their name. Picking a door slides it open while the others close.
 *
 * - Each photo is sized to the whole stage and the panel is a window over it, so opening a door
 *   reveals the picture rather than stretching it.
 * - Turns advance on their own; hovering or focusing pauses them, picking a door stops them.
 * - Left/right arrows, swipes and clicks all work; reduced motion keeps everything still.
 */
export function HeroCycle({ ways, fr }: { ways: HeroWay[]; fr: boolean }) {
  const [active, setActive] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => false);
  const running = !stopped && !paused && !still;
  const stage = useRef<HTMLDivElement>(null);
  const ctas = useRef<(HTMLAnchorElement | null)[]>([]);
  const focusOpen = useRef(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % ways.length), SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [active, running, ways.length]);

  const pick = useCallback((i: number) => {
    setActive((i + ways.length) % ways.length);
    setStopped(true);
  }, [ways.length]);

  // The open photo drifts a few pixels toward the pointer. Written straight to CSS variables
  // so moving the mouse never re-renders.
  const onPointerMove = (e: React.PointerEvent) => {
    if (still || e.pointerType !== "mouse" || !stage.current) return;
    const r = stage.current.getBoundingClientRect();
    stage.current.style.setProperty("--px", `${((e.clientX - r.left) / r.width - 0.5) * -18}px`);
    stage.current.style.setProperty("--py", `${((e.clientY - r.top) / r.height - 0.5) * -12}px`);
  };

  // Left and right arrows turn the stage from anywhere inside it.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    pick(active + step);
    focusOpen.current = true;
  };

  // After a keyboard pick, move focus to the newly opened door's call to action, since the
  // folded door that was pressed has just disappeared.
  useEffect(() => {
    if (!focusOpen.current) return;
    focusOpen.current = false;
    ctas.current[active]?.focus({ preventScroll: true });
  }, [active]);

  const now = ways[active];

  return (
    <div
      ref={stage}
      className={`relative w-full bg-ink ${KIND[now.mode].theme}`}
      style={{ "--px": "0px", "--py": "0px" } as React.CSSProperties}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => { setPaused(false); stage.current?.style.setProperty("--px", "0px"); stage.current?.style.setProperty("--py", "0px"); }}
      onFocus={() => setPaused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setPaused(false); }}
      onPointerMove={onPointerMove}
      onPointerDown={(e) => { swipeStart.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const s = swipeStart.current;
        swipeStart.current = null;
        if (!s || e.pointerType === "mouse") return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(e.clientY - s.y)) pick(active + (dx < 0 ? 1 : -1));
      }}
      onKeyDown={onKeyDown}
    >
      <div
        role="group"
        aria-roledescription={fr ? "carrousel" : "carousel"}
        aria-label={fr ? "Trois façons d'échanger" : "Three ways to trade"}
        className="flex h-[540px] w-full gap-px touch-pan-y select-none sm:h-[min(86svh,760px)] sm:min-h-[600px]"
      >
        {ways.map((w, i) => {
          const on = i === active;
          const k = KIND[w.mode];
          const num = String(i + 1).padStart(2, "0");
          return (
            <div
              key={w.mode}
              className={`group/door relative min-w-[52px] basis-0 overflow-hidden transition-[flex-grow] duration-[900ms] ease-[cubic-bezier(0.7,0,0.2,1)] sm:min-w-[96px] lg:min-w-[132px] ${k.theme} ${on ? "grow-[8]" : "grow hover:grow-[1.35]"}`}
            >
              {/* A stage-wide photo, centred on this panel, so opening the door reveals it. */}
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[100vw] -translate-x-1/2">
                <div
                  className={`absolute -inset-6 transition-[transform,scale,filter] duration-[1400ms] ease-out ${on ? "scale-100 saturate-100" : "scale-[1.08] saturate-[0.6]"}`}
                  style={on ? { transform: "translate3d(var(--px), var(--py), 0)" } : undefined}
                >
                  <Image src={w.img} alt={on ? w.alt : ""} fill priority={i === 0} sizes="100vw" className="object-cover" />
                </div>
              </div>

              {/* Legibility: deep at the bottom when open, an even tinted veil when folded. */}
              <span aria-hidden="true" className={`absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/5 transition-opacity duration-700 ${on ? "opacity-100" : "opacity-0"}`} />
              <span aria-hidden="true" className={`absolute inset-0 bg-ink/70 transition-opacity duration-700 ${on ? "opacity-0" : "opacity-100 group-hover/door:opacity-55"}`} />
              <span aria-hidden="true" className={`absolute inset-0 mix-blend-multiply transition-opacity duration-700 ${k.wash} ${on ? "opacity-0" : "opacity-100"}`} />
              <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 bg-accent transition-transform duration-700 origin-left ${on ? "scale-x-100" : "scale-x-0"}`} />

              {/* Folded door: number, mark and the name written up the side. */}
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`hero-door-${w.mode}`}
                aria-hidden={on}
                tabIndex={on ? -1 : 0}
                onClick={(e) => { pick(i); if (e.detail === 0) focusOpen.current = true; }}
                className={`absolute inset-0 z-10 flex flex-col items-center justify-between py-6 text-white transition-opacity duration-500 focus-visible:outline-offset-[-4px] sm:py-8 ${on ? "pointer-events-none opacity-0" : "cursor-pointer opacity-100"}`}
              >
                <span className="text-sm font-semibold tabular-nums text-white/70">{num}</span>
                <span className="flex flex-col items-center gap-3">
                  <span className="text-[17px] font-bold tracking-tight [writing-mode:vertical-rl] rotate-180 sm:text-2xl">{w.label}</span>
                  <span className={`mark ${k.mark} h-2.5! w-2.5! ring-2 ring-white/80`} aria-hidden="true" />
                </span>
                <span aria-hidden="true" className="hidden h-10 w-10 place-items-center rounded-full border border-white/40 transition-colors group-hover/door:border-white group-hover/door:bg-white group-hover/door:text-ink sm:grid">
                  <Arrow className="h-4 w-4" />
                </span>
              </button>

              {/* Open door: the headline and the way in. */}
              <div
                id={`hero-door-${w.mode}`}
                aria-hidden={!on}
                aria-live={on && !running ? "polite" : "off"}
                className={`absolute inset-0 flex flex-col justify-between p-5 text-white sm:p-10 lg:p-14 ${on ? "" : "invisible"}`}
              >
                <div className="flex items-center justify-between gap-4">
                  {on ? (
                    <span key={`${w.mode}-tag`} className="enter inline-flex items-center gap-2 rounded-full bg-black/35 px-3.5 py-1.5 text-sm font-semibold backdrop-blur [animation-delay:350ms]">
                      <span className={`mark ${k.mark} ring-1 ring-white/80`} aria-hidden="true" />{w.label}
                    </span>
                  ) : <span />}
                  <span className="hidden text-sm font-semibold tabular-nums text-white/75 sm:block">
                    {num} <span className="text-white/45">/ {String(ways.length).padStart(2, "0")}</span>
                  </span>
                </div>

                {on ? (
                  <div key={w.mode} className="max-w-[46rem]">
                    {/* Only the open door's headline is the page's h1. */}
                    <h1 id="hero" className="enter text-[34px] font-bold leading-[1.02] tracking-tight [animation-delay:380ms] sm:text-[64px] lg:text-[84px]">
                      {w.title}
                    </h1>
                    <p className="enter mt-3 max-w-xl text-base text-white/90 [animation-delay:480ms] sm:mt-5 sm:text-xl">{w.line}</p>
                    <div className="enter mt-6 flex flex-wrap items-center gap-3 [animation-delay:580ms] sm:mt-9">
                      <Link ref={(el) => { ctas.current[i] = el; }} href={w.href} draggable={false}
                        className="press group/cta inline-flex min-h-12 items-center gap-3 rounded-xl bg-accent px-6 text-base font-semibold text-white shadow-lg transition-colors hover:bg-accent-dark sm:min-h-14 sm:px-7 sm:text-lg">
                        {w.cta}
                        <Arrow className="h-5 w-5 transition-transform duration-300 group-hover/cta:translate-x-1" />
                      </Link>
                      <button type="button" onClick={() => pick(i + 1)}
                        className="press inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold text-white/85 hover:text-white sm:min-h-14">
                        {fr ? "Suivant" : "Next"}: {ways[(i + 1) % ways.length].label}
                        <Arrow className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Timer: a hairline that fills along the bottom of the open door. */}
              {on && running ? (
                <span key={`${active}-timer`} aria-hidden="true" className="hero-progress absolute bottom-0 left-0 z-10 h-[3px] bg-white/80"
                  style={{ animationDuration: `${SECONDS}s` }} />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
