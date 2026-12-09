"use client";

import { useState, ViewTransition } from "react";

/** The listing's photos: one big, the rest as thumbnails. The first photo morphs in from the card. */
export function Gallery({ shareCode, urls, title, noPhoto }: { shareCode: string; urls: string[]; title: string; noPhoto: string }) {
  const [current, setCurrent] = useState(0);
  if (urls.length === 0) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-[28px] border-2 border-ink bg-fog text-zinc-600">
        <svg viewBox="0 0 48 48" className="h-14 w-14" aria-hidden="true"><path d="M8 14h32v24H8zM16 14l4-6h8l4 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="24" cy="26" r="6" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
        <span className="font-semibold">{noPhoto}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ViewTransition name={`photo-${shareCode}`} share="morph" default="none">
        <div className="overflow-hidden rounded-[28px] border-2 border-ink bg-white shadow-ink">
          {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload */}
          <img key={urls[current]} src={urls[current]} alt={current === 0 ? title : `${title} (${current + 1}/${urls.length})`}
            className="aspect-[4/3] w-full animate-[rise_.35s_ease-out_both] object-cover" />
        </div>
      </ViewTransition>
      {urls.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {urls.map((u, i) => (
            <li key={u} className="shrink-0">
              <button type="button" onClick={() => setCurrent(i)} aria-pressed={current === i}
                aria-label={`${i + 1} / ${urls.length}`}
                className={`block overflow-hidden rounded-2xl border-2 transition-transform ${current === i ? "-translate-y-1 border-ink shadow-ink-sm" : "border-zinc-300 hover:border-ink"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL */}
                <img src={u} alt="" loading="lazy" className="h-16 w-20 object-cover sm:h-20 sm:w-24" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
