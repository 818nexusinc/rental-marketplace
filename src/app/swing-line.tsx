"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { HeroTag } from "./home-hero";

/**
 * Listings hanging on a washing line. Each tag is a small pendulum: the pointer brushing past
 * pushes it, and it can be grabbed and flung. A tap without dragging opens the listing.
 * With reduced motion the tags simply hang still.
 */

// Where each tag hangs along the line (0 = left end, 1 = right end), on phones and on wide screens.
const SPOTS = [
  { x: 0.14, xm: 0.17, string: 44, tilt: -2 },
  { x: 0.38, xm: 0.5, string: 132, tilt: 3 },
  { x: 0.62, xm: 0.83, string: 70, tilt: -3 },
  { x: 0.86, xm: -1, string: 160, tilt: 2 },
];

// The line is a quadratic curve 10px below the top at both ends, sagging SAG px in the middle.
const SAG = 34;
const lineY = (f: number) => 10 + 4 * SAG * f * (1 - f);

interface Body {
  angle: number; // radians, positive swings the tag to the right
  speed: number;
}

export function SwingLine({ tags, tones, label, hint }: { tags: HeroTag[]; tones: string[]; label: string; hint: string }) {
  const wrappers = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<Body[]>(SPOTS.map((s) => ({ angle: (s.tilt * Math.PI) / 180, speed: 0 })));
  const drag = useRef<{ i: number; pivotX: number; pivotY: number; last: number; lastT: number; moved: boolean } | null>(null);
  const lastPointer = useRef<{ x: number; t: number } | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let visible = true;
    let prev = performance.now();
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !frame) { prev = performance.now(); frame = requestAnimationFrame(tick); }
    });
    if (wrappers.current[0]?.parentElement) io.observe(wrappers.current[0].parentElement);

    function tick(now: number) {
      const dt = Math.min((now - prev) / 1000, 1 / 30);
      prev = now;
      bodies.current.forEach((b, i) => {
        if (drag.current?.i === i) return;
        const stiffness = 26 - SPOTS[i].string / 12; // longer strings swing slower
        const breeze = 0.35 * Math.sin(now / 1400 + i * 1.7); // a light sea breeze keeps them alive
        b.speed += (-stiffness * Math.sin(b.angle) - 1.1 * b.speed + breeze) * dt;
        b.angle += b.speed * dt;
      });
      bodies.current.forEach((b, i) => {
        const el = wrappers.current[i];
        if (el) el.style.transform = `rotate(${(-b.angle * 180) / Math.PI}deg)`;
      });
      frame = visible ? requestAnimationFrame(tick) : 0;
    }
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); io.disconnect(); };
  }, []);

  // Brushing past a tag nudges it in the direction the pointer is moving.
  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    const now = e.timeStamp;
    const prev = lastPointer.current;
    lastPointer.current = { x: e.clientX, t: now };
    const d = drag.current;
    if (d) {
      const angle = Math.max(-1.2, Math.min(1.2, Math.atan2(e.clientX - d.pivotX, Math.max(20, e.clientY - d.pivotY))));
      const b = bodies.current[d.i];
      const dtSec = Math.max((now - d.lastT) / 1000, 1 / 120);
      b.speed = (angle - d.last) / dtSec;
      b.angle = angle;
      if (Math.abs(angle - d.last) > 0.01) d.moved = true;
      d.last = angle;
      d.lastT = now;
      const el = wrappers.current[d.i];
      if (el) el.style.transform = `rotate(${(-angle * 180) / Math.PI}deg)`;
      return;
    }
    if (!prev || e.pointerType !== "mouse") return;
    const vx = (e.clientX - prev.x) / Math.max(now - prev.t, 8); // px per ms
    wrappers.current.forEach((el, i) => {
      if (!el) return;
      const r = el.lastElementChild?.getBoundingClientRect();
      if (!r || e.clientX < r.left - 12 || e.clientX > r.right + 12 || e.clientY < r.top || e.clientY > r.bottom) return;
      bodies.current[i].speed -= vx * 0.9;
      if (!touched) setTouched(true);
    });
  }

  function onDown(i: number, e: ReactPointerEvent<HTMLDivElement>) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || e.button !== 0) return;
    const el = wrappers.current[i];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const b = bodies.current[i];
    drag.current = { i, pivotX: r.left + r.width / 2, pivotY: r.top, last: b.angle, lastT: e.timeStamp, moved: false };
    // The pivot is where the peg holds the string.
    const peg = el.querySelector<HTMLElement>("[data-peg]")?.getBoundingClientRect();
    if (peg) { drag.current.pivotX = peg.left + peg.width / 2; drag.current.pivotY = peg.top; }
    setTouched(true);
  }

  const suppressClick = useRef(false);

  function onUp() {
    const d = drag.current;
    if (!d) return;
    // A fling keeps its release speed, within reason.
    const b = bodies.current[d.i];
    b.speed = Math.max(-14, Math.min(14, b.speed));
    if (d.moved) suppressClick.current = true;
    drag.current = null;
  }

  return (
    <div className="relative h-[230px] select-none sm:h-[280px] md:h-[440px]" role="group" aria-label={label}
      onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onUp}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 top-0 h-[100px] w-full overflow-visible">
        <path d={`M0 10 Q500 ${10 + 2 * SAG} 1000 10`} stroke="var(--color-ink)" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      {tags.slice(0, SPOTS.length).map((tag, i) => {
        const s = SPOTS[i];
        const onPhone = s.xm >= 0;
        return (
          <div key={tag.href + i}
            ref={(el) => { wrappers.current[i] = el; }}
            className={`absolute w-[31%] max-w-[200px] origin-top md:w-[24%] md:max-w-none ${onPhone ? "" : "hidden md:block"} left-[calc(var(--xm)*100%_-_15.5%)] top-[var(--ym)] md:left-[calc(var(--x)*100%_-_12%)] md:top-[var(--y)]`}
            style={{
              "--s": `${s.string}px`, "--sm": `${Math.round(s.string * 0.55)}px`, "--x": s.x, "--xm": Math.max(s.xm, 0), "--y": `${lineY(s.x) - 6}px`, "--ym": `${lineY(Math.max(s.xm, 0)) - 6}px`,
              transform: `rotate(${s.tilt}deg)`,
            } as React.CSSProperties}>
            <span data-peg aria-hidden="true" className="absolute left-1/2 top-0 z-10 h-4 w-2.5 -translate-x-1/2 -translate-y-1/3 rounded-sm border-2 border-ink bg-white" />
            <span aria-hidden="true" className="mx-auto block h-[var(--sm)] w-0.5 bg-ink md:h-[var(--s)]" />
            <div
              onPointerDown={(e) => onDown(i, e)}
              onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); suppressClick.current = false; } }}
              className="cursor-grab touch-pan-y active:cursor-grabbing">
              <Link href={tag.href} draggable={false}
                className={`relative flex flex-col gap-1.5 rounded-[20px] border-2 border-ink p-3 pt-7 shadow-ink-sm transition-[filter] hover:brightness-105 sm:p-4 sm:pt-8 ${tones[i % tones.length]}`}>
                <span aria-hidden="true" className="absolute left-1/2 top-2.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-ink bg-white" />
                {tag.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized
                  <img src={tag.photoUrl} alt="" loading="lazy" draggable={false} className="hidden aspect-[4/3] w-full rounded-xl border-2 border-ink object-cover sm:block" />
                ) : null}
                <span className="font-display text-lg font-bold leading-tight lg:text-xl">
                  {tag.price}{tag.unit ? <span className="font-sans text-sm font-bold">{tag.unit}</span> : null}
                </span>
                <span className="line-clamp-2 text-sm font-bold leading-snug sm:text-base">{tag.title}</span>
                {tag.place ? <span className="hidden text-sm sm:block">{tag.place}</span> : null}
              </Link>
            </div>
          </div>
        );
      })}
      <p aria-hidden="true"
        className={`hand pointer-events-none absolute bottom-0 left-[2%] hidden -rotate-6 items-center gap-2 text-xl text-ink transition-opacity duration-700 md:flex ${touched ? "opacity-0" : "opacity-100"}`}>
        <svg viewBox="0 0 60 40" className="h-8 w-12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M55 30 C40 36 18 34 12 14" /><path d="M5 20 L12 12 L20 19" />
        </svg>
        {hint}
      </p>
    </div>
  );
}
