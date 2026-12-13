"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "compare";
const MAX = 4;
const listeners = new Set<() => void>();
function read(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX) : []; } catch { return []; }
}
function write(codes: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(codes.slice(0, MAX))); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}
let cache = "[]";
function snapshot() { const v = JSON.stringify(read()); if (v !== cache) cache = v; return cache; }
function subscribe(l: () => void) { listeners.add(l); window.addEventListener("storage", l); return () => { listeners.delete(l); window.removeEventListener("storage", l); }; }
function useCompare(): string[] { return JSON.parse(useSyncExternalStore(subscribe, snapshot, () => "[]")) as string[]; }

/** "Compare" checkbox for one listing (up to 4 at once). */
export function CompareToggle({ code, fr }: { code: string; fr: boolean }) {
  const codes = useCompare();
  const on = codes.includes(code);
  const full = !on && codes.length >= MAX;
  return (
    <label className={`inline-flex items-center gap-1.5 text-xs ${full ? "text-zinc-400" : "text-zinc-600"}`} title={full ? (fr ? "4 articles au maximum" : "Up to 4 items") : undefined}>
      <input type="checkbox" checked={on} disabled={full} onChange={() => write(on ? codes.filter((c) => c !== code) : [...codes, code])} />
      {fr ? "Comparer" : "Compare"}
    </label>
  );
}

/** Bar shown while items are picked for comparison. */
export function CompareBar({ fr }: { fr: boolean }) {
  const codes = useCompare();
  if (codes.length === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-20 z-30 mx-auto flex w-fit items-center gap-3 rounded-full bg-ink px-5 py-2.5 text-sm text-white shadow-lg sm:bottom-6">
      <span>{fr ? `${codes.length} à comparer` : `${codes.length} to compare`}</span>
      {codes.length >= 2 ? <Link href={`/compare?codes=${codes.join(",")}`} className="font-semibold underline">{fr ? "Comparer" : "Compare"}</Link> : <span className="text-white/70">{fr ? "choisissez-en un autre" : "pick one more"}</span>}
      <button type="button" onClick={() => write([])} className="text-white/70 underline">{fr ? "Effacer" : "Clear"}</button>
    </div>
  );
}
