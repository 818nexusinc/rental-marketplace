"use client";

import { useEffect } from "react";

/**
 * Home page: one wheel turn (or trackpad flick) moves exactly one full-screen section.
 * Touch and keyboard use the CSS scroll snapping in globals.css; browsers treat wheels differently
 * (a small turn can snap back), so wheel input is handled here. A trackpad's inertia tail is
 * swallowed until it stops, so one flick never skips a section.
 */
export function SectionScroller() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("home-snap"); // scroll snapping (globals.css) only while the home page shows
    let lockedUntil = 0;
    let lastWheel = 0;
    let pending = 0;

    const stops = () => {
      const header = parseFloat(getComputedStyle(root).getPropertyValue("--site-header-h")) || 0;
      const tops = [...document.querySelectorAll<HTMLElement>("main .fit-screen, main .band")]
        .filter((el) => el.offsetParent !== null) // skip pages Next keeps hidden
        .map((el) => Math.round(el.getBoundingClientRect().top + window.scrollY - header));
      const bottom = root.scrollHeight - window.innerHeight; // the footer
      return [...new Set([...tops, bottom])].filter((y) => y >= 0 && y <= bottom).sort((a, b) => a - b);
    };

    /** Is the wheel meant for something inside the page that scrolls on its own (a menu, a dialog)? */
    const innerScroller = (el: EventTarget | null) => {
      for (let n = el instanceof Element ? el : null; n && n !== document.body; n = n.parentElement) {
        const oy = getComputedStyle(n).overflowY;
        if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return true;
      }
      return false;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY) || innerScroller(e.target)) return;
      const list = stops();
      const y = window.scrollY;
      // Below the last stop (inside a tall footer) the page scrolls normally.
      if (y > list[list.length - 1] + 2) return;
      e.preventDefault();

      const now = performance.now();
      const quiet = now - lastWheel > 220; // a new gesture, not the inertia of the last one
      lastWheel = now;
      if (now < lockedUntil && !quiet) { lockedUntil = Math.max(lockedUntil, now + 120); return; }
      if (now < lockedUntil) return;

      pending += e.deltaY;
      if (Math.abs(pending) < 24) return; // ignore tiny trackpad jitters
      const down = pending > 0;
      pending = 0;

      const target = down ? list.find((t) => t > y + 4) : [...list].reverse().find((t) => t < y - 4);
      if (target === undefined) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
      lockedUntil = now + (reduce ? 250 : 750);
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    return () => { window.removeEventListener("wheel", onWheel); root.classList.remove("home-snap"); };
  }, []);
  return null;
}
