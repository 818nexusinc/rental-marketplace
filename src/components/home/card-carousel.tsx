"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Cards in a row that slide: three at a time on wide screens, two on tablets, one and a peek on
 * phones. Swipe or use the arrows; the row snaps to whole cards. `header` sits left of the arrows;
 * without a header the arrows sit in the footer row.
 * With `rows={2}` each slide holds two cards stacked, so the carousel shows two rows of three.
 * With `sideArrows` the arrows float at the left and right edges, centred on the cards, so the
 * cards themselves sit in the middle of the space (phones swipe and show no arrows).
 */
export function CardCarousel({ children, header, footer, label, fr = false, rows = 1, className = "", sideArrows = false }: {
  children: ReactNode; header?: ReactNode; footer?: ReactNode; label: string; fr?: boolean; rows?: 1 | 2; className?: string; sideArrows?: boolean;
}) {
  const row = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    el.addEventListener("scroll", check, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", check); };
  }, []);

  const slide = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const card = el.querySelector("li");
    const step = card ? card.getBoundingClientRect().width + 20 : el.clientWidth;
    const perView = Math.max(1, Math.round(el.clientWidth / step));
    el.scrollBy({ left: dir * step * perView, behavior: "smooth" });
  };

  const all = Children.toArray(children);
  const items: ReactNode[][] = [];
  for (let i = 0; i < all.length; i += rows) items.push(all.slice(i, i + rows));
  const arrow = "press grid size-11 place-items-center rounded-full border border-line-strong bg-white text-ink transition hover:border-ink disabled:cursor-default disabled:opacity-35 disabled:hover:border-line-strong";
  const arrows = items.length > 1 ? (
    <div className="flex shrink-0 gap-2">
      <button type="button" className={arrow} onClick={() => slide(-1)} disabled={edges.start} aria-label={fr ? "Précédents" : "Previous"}>
        <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
      </button>
      <button type="button" className={arrow} onClick={() => slide(1)} disabled={edges.end} aria-label={fr ? "Suivants" : "Next"}>
        <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>
      </button>
    </div>
  ) : null;
  const side = "press absolute top-1/2 z-10 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white text-ink shadow-[0_8px_24px_-8px_rgb(11_38_54/0.45)] ring-1 ring-line transition hover:ring-ink disabled:pointer-events-none disabled:opacity-0 sm:grid";
  if (sideArrows) {
    return (
      <div className={`relative min-w-0 ${className}`}>
        <ul ref={row} aria-label={label} tabIndex={0} className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-px-4 px-4 outline-none focus-visible:ring-2 focus-visible:ring-ink sm:mx-0 sm:scroll-px-0 sm:px-0">
          {items.map((item, i) => (
            <li key={i} className={`min-w-0 shrink-0 snap-start sm:basis-[calc((100%-1.25rem)/2)] lg:basis-[calc((100%-2.5rem)/3)] ${rows === 2
              ? "grid basis-[88%] grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-5"
              : "flex basis-[82%] flex-col gap-5 [&>*]:w-full"}`}>
              {item}
            </li>
          ))}
        </ul>
        {items.length > 1 ? (
          <>
            <button type="button" className={`${side} left-0 -translate-x-1/2`} onClick={() => slide(-1)} disabled={edges.start} aria-label={fr ? "Précédents" : "Previous"}>
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
            </button>
            <button type="button" className={`${side} right-0 translate-x-1/2`} onClick={() => slide(1)} disabled={edges.end} aria-label={fr ? "Suivants" : "Next"}>
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>
            </button>
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div className={`flex min-w-0 flex-col gap-4 ${className}`}>
      {header ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">{header}</div>
          {arrows}
        </div>
      ) : null}
      <ul ref={row} aria-label={label} tabIndex={0}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-px-4 px-4 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ink sm:mx-0 sm:scroll-px-0 sm:px-0">
        {items.map((item, i) => (
          <li key={i} className={`min-w-0 shrink-0 snap-start sm:basis-[calc((100%-1.25rem)/2)] lg:basis-[calc((100%-2.5rem)/3)] ${rows === 2
            // Two per slide: side by side on phones and tablets (one row), stacked on desktop (two rows).
            ? "grid basis-[88%] grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-5"
            : "flex basis-[82%] flex-col gap-5 [&>*]:w-full"}`}>
            {item}
          </li>
        ))}
      </ul>
      {footer || (!header && arrows) ? (
        // Without a footer this row only holds the arrows; phones swipe instead, so it's hidden there.
        <div className={`flex-wrap items-center justify-between gap-3 ${footer ? "flex" : "hidden sm:flex"}`}>
          <div className="min-w-0 flex-1">{footer}</div>
          {header ? null : arrows}
        </div>
      ) : null}
    </div>
  );
}
