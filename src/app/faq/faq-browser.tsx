"use client";

import { useMemo, useState } from "react";

export interface FaqItem { q: string; a: string; group: string }
export interface FaqTab { id: string; label: string; tone: string }

/** Search and filter the questions; answers open in place. */
export function FaqBrowser({ tabs, items, fr }: { tabs: FaqTab[]; items: FaqItem[]; fr: boolean }) {
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () => items.filter((i) => (tab === "all" || i.group === tab) && (!needle || `${i.q} ${i.a}`.toLowerCase().includes(needle))),
    [items, tab, needle],
  );
  const groups = tabs.filter((g) => shown.some((i) => i.group === g.id));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <label className="relative block max-w-2xl">
          <span className="sr-only">{fr ? "Chercher une question" : "Search the questions"}</span>
          <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4" strokeLinecap="round" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={fr ? "Chercher : dépôt, annulation, versement…" : "Search: deposit, cancel, payout…"}
            className="h-14 w-full rounded-2xl border border-line-strong bg-white pl-12 pr-4 text-lg outline-none focus:border-ink focus:ring-4 focus:ring-fog" />
        </label>
        <div role="tablist" aria-label={fr ? "Sujets" : "Topics"} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {[{ id: "all", label: fr ? "Tout" : "All", tone: "bg-ink" }, ...tabs].map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
              className={`press inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${tab === x.id ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:border-ink"}`}>
              {x.id !== "all" ? <span aria-hidden="true" className={`size-2 rounded-full ${x.tone}`} /> : null}{x.label}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl bg-fog p-6 text-zinc-700">{fr ? "Aucune réponse ne correspond. Essayez un autre mot." : "No answers match. Try another word."}</p>
      ) : (
        groups.map((g) => (
          <section key={g.id} aria-labelledby={`faq-${g.id}`} className="flex flex-col gap-3">
            <h2 id={`faq-${g.id}`} className="flex items-center gap-2.5 text-xl font-bold"><span aria-hidden="true" className={`size-2.5 rounded-full ${g.tone}`} />{g.label}</h2>
            <div className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
              {shown.filter((i) => i.group === g.id).map((i) => (
                <details key={i.q} className="group" open={Boolean(needle)}>
                  <summary className="flex cursor-pointer items-center justify-between gap-4 px-5 py-4 text-[17px] font-semibold text-ink hover:bg-fog">{i.q}</summary>
                  <p className="max-w-[75ch] whitespace-pre-line px-5 pb-5 text-zinc-700">{i.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
