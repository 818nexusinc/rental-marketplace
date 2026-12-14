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
  const all = [{ id: "all", label: fr ? "Toutes les questions" : "All questions", tone: "bg-ink" }, ...tabs];
  const count = (id: string) => (id === "all" ? items.length : items.filter((i) => i.group === id).length);

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-12">
      <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--site-header-h)+1.5rem)] lg:self-start">
        <label className="relative block">
          <span className="sr-only">{fr ? "Chercher une question" : "Search the questions"}</span>
          <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4" strokeLinecap="round" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={fr ? "Dépôt, annulation…" : "Deposit, cancel…"}
            className="h-12 w-full rounded-xl border border-line-strong bg-white pl-11 pr-3 text-base outline-none focus:border-ink focus:ring-4 focus:ring-fog" />
        </label>
        <nav aria-label={fr ? "Sujets" : "Topics"} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
          {all.map((x) => (
            <button key={x.id} type="button" aria-pressed={tab === x.id} onClick={() => setTab(x.id)}
              className={`press flex h-10 shrink-0 items-center gap-2.5 rounded-full border px-4 text-sm font-semibold transition-colors lg:h-11 lg:rounded-lg lg:border-0 lg:px-3 lg:text-[15px] ${tab === x.id ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:bg-fog lg:bg-transparent"}`}>
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tab === x.id && x.id === "all" ? "bg-white" : x.tone}`} />
              <span className="lg:flex-1 lg:text-left">{x.label}</span>
              <span className={`hidden text-xs tabular-nums lg:inline ${tab === x.id ? "text-white/70" : "text-zinc-500"}`}>{count(x.id)}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-col gap-8">
        {shown.length === 0 ? (
          <p className="rounded-2xl bg-fog px-5 py-4 text-zinc-700">{fr ? "Aucune réponse ne correspond. Essayez un autre mot." : "No answers match. Try another word."}</p>
        ) : (
          groups.map((g) => (
            <section key={g.id} aria-labelledby={`faq-${g.id}`} className="flex flex-col gap-3">
              <h2 id={`faq-${g.id}`} className="flex items-center gap-2.5 text-xl font-bold leading-tight"><span aria-hidden="true" className={`size-2.5 rounded-full ${g.tone}`} />{g.label}</h2>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
                {shown.filter((i) => i.group === g.id).map((i) => (
                  <details key={i.q} className="group" open={Boolean(needle)}>
                    <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 text-base font-semibold leading-snug text-ink hover:bg-fog sm:px-6">{i.q}</summary>
                    <p className="max-w-[92ch] px-5 pb-5 text-[15px] leading-7 text-zinc-700 sm:px-6">{i.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
