"use client";

import { useEffect } from "react";

/** Counts one view of the featured row per page view, once it's on screen. */
export function FeaturedBeacon({ ids }: { ids: string[] }) {
  useEffect(() => {
    const el = document.getElementById("featured");
    if (!el || !ids.length) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        obs.disconnect();
        void fetch("/api/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }), keepalive: true }).catch(() => {});
      }
    }, { threshold: 0.4 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ids]);
  return null;
}
