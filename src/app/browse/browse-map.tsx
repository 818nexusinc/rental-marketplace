"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export interface MapPoint { code: string; title: string; price: string; lat: number; lng: number }

/** Results on a map. Points are approximate (about 1 km) to keep people's homes private. */
export function BrowseMap({ points, fr }: { points: MapPoint[]; fr: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 15, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const bounds: [number, number][] = [];
      // Listings at the same approximate spot share one marker with a list.
      const groups = new Map<string, MapPoint[]>();
      for (const p of points) { const k = `${p.lat},${p.lng}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
      for (const [, g] of groups) {
        const { lat, lng } = g[0];
        bounds.push([lat, lng]);
        const html = g.map((p) => `<a href="/l/${encodeURIComponent(p.code)}" style="display:block;font-weight:600">${escape(p.title)}</a><span>${escape(p.price)}</span>`).join("<hr style='margin:4px 0'/>");
        L.circleMarker([lat, lng], { radius: 9 + Math.min(g.length, 6), color: "#0C7A7B", weight: 2, fillOpacity: 0.35 }).bindPopup(html).addTo(map);
      }
      if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
      else map.setView([46.09, -64.78], 10); // Moncton
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [points]);
  return (
    <div className="flex flex-col gap-2">
      <div ref={el} className="h-[480px] w-full overflow-hidden rounded-2xl border border-line" role="region" aria-label={fr ? "Carte des résultats" : "Map of results"} />
      <p className="text-xs text-zinc-500">{fr ? "Emplacements approximatifs (environ 1 km) pour protéger la vie privée." : "Locations are approximate (about 1 km) to protect privacy."}</p>
    </div>
  );
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
