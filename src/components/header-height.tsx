"use client";

import { useEffect } from "react";

/**
 * Publishes the sticky header's real height as --site-header-h (and the phone tab bar's as --tab-bar-h), so home sections can fill exactly
 * the screen under it (the CSS default covers the first paint). Updates when the header wraps,
 * fonts load or the window is resized.
 */
export function HeaderHeight() {
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const root = document.documentElement;
    const bar = document.querySelector<HTMLElement>("[data-tab-bar]");
    const set = () => {
      root.style.setProperty("--site-header-h", `${Math.round(header.getBoundingClientRect().height)}px`);
      // The phone tab bar is hidden (display:none) on desktop, so it measures 0 there.
      root.style.setProperty("--tab-bar-h", `${bar ? Math.round(bar.getBoundingClientRect().height) : 0}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(header);
    if (bar) ro.observe(bar);
    window.addEventListener("resize", set);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", set);
    };
  }, []);
  return null;
}
