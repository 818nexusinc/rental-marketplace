"use client";

import { useEffect } from "react";

/**
 * Publishes the sticky header's real height as --site-header-h and the phone tab bar's as
 * --tab-bar-h, so home sections fill exactly the screen between them (the CSS defaults cover the
 * first paint). Updates when the header wraps, fonts load, the window is resized, or the tab bar
 * is swapped in (it first renders as a placeholder, then streams in for real).
 */
export function HeaderHeight() {
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const root = document.documentElement;
    let watched: HTMLElement | null = null;
    let frame = 0;
    const ro = new ResizeObserver(() => schedule());
    function set() {
      frame = 0;
      root.style.setProperty("--site-header-h", `${Math.round(header!.getBoundingClientRect().height)}px`);
      // Always look the tab bar up again: the one seen earlier may have been replaced.
      const bar = document.querySelector<HTMLElement>("[data-tab-bar]");
      if (bar !== watched) {
        if (watched) ro.unobserve(watched);
        if (bar) ro.observe(bar);
        watched = bar;
      }
      // No tab bar yet: keep the CSS default. Hidden on wide screens: measures 0.
      if (bar) root.style.setProperty("--tab-bar-h", `${Math.round(bar.getBoundingClientRect().height)}px`);
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(set); }
    set();
    ro.observe(header);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => {
      ro.disconnect();
      mo.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return null;
}
