"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { completionFor } from "@/modules/search/rank";
import type { Suggestions } from "@/modules/search/suggest";

type Option = { key: string; href: string; group: "listing" | "category" | "request" | "page" | "search"; label: string; sub?: string; image?: string | null; tone?: string };

const TONE: Record<string, string> = { rent: "bg-rent-soft text-rent-dark", buy: "bg-buy-soft text-buy-dark", free: "bg-give-soft text-give-dark" };
const empty: Suggestions = { listings: [], categories: [], requests: [], pages: [] };

/**
 * The header search. As you type it suggests live listings, categories, wanted requests and site
 * pages, and offers to complete the word in grey (Tab or → accepts). Arrow keys move, Enter opens
 * the highlighted suggestion, or searches for what you typed.
 */
export function SmartSearch({ fr, compact = false }: { fr: boolean; compact?: boolean }) {
  const router = useRouter();
  const id = useId();
  const listId = `${id}-list`;
  const [q, setQ] = useState("");
  const [data, setData] = useState<Suggestions>(empty);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Fetch suggestions shortly after typing stops; drop answers to older keystrokes.
  useEffect(() => {
    const typed = q.trim();
    if (typed.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/suggest?q=${encodeURIComponent(typed)}${fr ? "&lang=fr" : ""}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : empty))
        .then((d: Suggestions) => { setData(d); setActive(-1); })
        .catch(() => undefined);
    }, 140);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, fr]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const typed = q.trim();
  const shown = typed.length >= 2 ? data : empty;
  const options: Option[] = useMemo(() => {
    if (!typed) return [];
    const searchHref = `/browse?q=${encodeURIComponent(typed)}${fr ? "&lang=fr" : ""}`;
    return [
      ...shown.listings.map((l) => ({ key: l.href, href: l.href, group: "listing" as const, label: l.title, sub: [l.price, l.city].filter(Boolean).join(" · "), image: l.image, tone: l.mode })),
      ...shown.categories.map((c) => ({ key: c.href, href: c.href, group: "category" as const, label: c.name, sub: fr ? "Catégorie" : "Category" })),
      ...shown.requests.map((r) => ({ key: r.href, href: r.href, group: "request" as const, label: r.title, sub: `${fr ? "Recherché" : "Wanted"}${r.city ? ` · ${r.city}` : ""}` })),
      ...shown.pages.map((p) => ({ key: p.href, href: p.href, group: "page" as const, label: p.name })),
      { key: "search", href: searchHref, group: "search" as const, label: fr ? `Chercher « ${typed} »` : `Search for “${typed}”` },
    ];
  }, [shown, typed, fr]);

  // The grey completion after the cursor, from the best suggestion that starts with what's typed.
  const ghost = useMemo(() => completionFor(q, [
    ...shown.listings.map((l) => l.title), ...shown.categories.map((c) => c.name), ...shown.requests.map((r) => r.title), ...shown.pages.map((p) => p.name),
  ]), [q, shown]);

  const go = (href: string) => { setOpen(false); router.push(href); };
  const accept = () => { if (ghost) { setQ(q + ghost); setOpen(true); } };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
    else if (e.key === "Escape") { setOpen(false); setActive(-1); }
    else if ((e.key === "Tab" && ghost && !e.shiftKey) || (e.key === "ArrowRight" && ghost && input.current?.selectionStart === q.length)) { e.preventDefault(); accept(); }
    else if (e.key === "Enter" && open && active >= 0 && options[active]) { e.preventDefault(); go(options[active].href); }
  };

  const groups: { key: Option["group"]; en: string; fr: string }[] = [
    { key: "listing", en: "Listings", fr: "Annonces" }, { key: "category", en: "Categories", fr: "Catégories" },
    { key: "request", en: "Wanted", fr: "Recherché" }, { key: "page", en: "Pages", fr: "Pages" },
  ];
  const showList = open && typed.length >= 1 && options.length > 0;

  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <form action="/browse" role="search" onSubmit={() => setOpen(false)}
        className={`flex min-w-0 flex-1 items-center rounded-xl border border-line-strong bg-white p-1 transition-shadow focus-within:border-rent focus-within:shadow-[0_0_0_4px_var(--color-rent-soft)] ${compact ? "h-12" : "h-11"}`}>
        {fr ? <input type="hidden" name="lang" value="fr" /> : null}
        <span className="pl-2.5 text-zinc-500" aria-hidden="true">
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
        </span>
        <div className="relative h-full min-w-0 flex-[1.6]">
          {/* Completion hint: the typed text (invisible) followed by the rest in grey. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden px-2.5 text-[15px] whitespace-pre">
            <span className="invisible">{q}</span><span className="text-zinc-400">{open ? ghost : ""}</span>
          </span>
          <label className="sr-only" htmlFor={`${id}-q`}>{fr ? "Que cherchez-vous?" : "What are you looking for?"}</label>
          <input ref={input} id={`${id}-q`} name="q" type="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="both"
            aria-activedescendant={showList && active >= 0 ? `${id}-o${active}` : undefined}
            value={q} onChange={(e) => { setQ(e.currentTarget.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
            placeholder={fr ? "Tente, perceuse, vélo, canapé…" : "Tent, drill, bike, sofa…"}
            className="relative h-full w-full min-w-0 bg-transparent px-2.5 text-[15px] outline-none placeholder:text-zinc-500" />
        </div>
        {compact ? null : (
          <>
            <span className="h-6 w-px bg-line" aria-hidden="true" />
            <label className="sr-only" htmlFor={`${id}-city`}>{fr ? "Ville" : "Town"}</label>
            <input id={`${id}-city`} name="city" placeholder={fr ? "Ville" : "Town"} autoComplete="address-level2"
              className="h-full w-28 min-w-0 bg-transparent px-3 text-[15px] outline-none placeholder:text-zinc-500 xl:w-36" />
            <button type="submit" className="press inline-flex h-9 items-center rounded-lg bg-rent px-4 text-[15px] font-semibold text-white hover:bg-rent-dark">
              {fr ? "Chercher" : "Search"}
            </button>
          </>
        )}
      </form>

      {showList ? (
        <div id={listId} role="listbox" aria-label={fr ? "Suggestions" : "Suggestions"}
          className="reveal absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-ink">
          {groups.map((g) => {
            const items = options.map((o, i) => ({ o, i })).filter(({ o }) => o.group === g.key);
            if (!items.length) return null;
            return (
              <div key={g.key} role="group" aria-label={fr ? g.fr : g.en}>
                <p className="px-2.5 pt-2 pb-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{fr ? g.fr : g.en}</p>
                {items.map(({ o, i }) => (
                  <Row key={o.key} o={o} id={`${id}-o${i}`} active={i === active} typed={typed} onPick={() => go(o.href)} onHover={() => setActive(i)} />
                ))}
              </div>
            );
          })}
          {options.filter((o) => o.group === "search").map((o) => {
            const i = options.indexOf(o);
            return <Row key={o.key} o={o} id={`${id}-o${i}`} active={i === active} typed={typed} onPick={() => go(o.href)} onHover={() => setActive(i)} />;
          })}
        </div>
      ) : null}
    </div>
  );
}

/** One suggestion, with what was typed shown in bold. */
function Row({ o, id, active, typed, onPick, onHover }: { o: Option; id: string; active: boolean; typed: string; onPick: () => void; onHover: () => void }) {
  const at = o.label.toLowerCase().indexOf(typed.toLowerCase());
  const label = at >= 0 && typed
    ? <>{o.label.slice(0, at)}<b className="font-semibold text-ink">{o.label.slice(at, at + typed.length)}</b>{o.label.slice(at + typed.length)}</>
    : o.label;
  return (
    <div id={id} role="option" aria-selected={active} onMouseDown={(e) => { e.preventDefault(); onPick(); }} onMouseEnter={onHover}
      className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[15px] ${active ? "bg-fog" : ""} ${o.group === "search" ? "mt-1 border-t border-line pt-2.5 font-semibold text-rent-dark" : "text-zinc-700"}`}>
      {o.group === "listing" ? (
        // eslint-disable-next-line @next/next/no-img-element -- small public thumbnail
        o.image ? <img src={o.image} alt="" className="size-10 shrink-0 rounded-md object-cover" /> : <span className="size-10 shrink-0 rounded-md bg-fog" />
      ) : (
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md bg-fog text-zinc-500">
          <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {o.group === "category" ? <path d="M3 5h6v6H3zM11 5h6v6h-6zM3 13h6v4H3zM11 13h6v4h-6z" /> : o.group === "request" ? <path d="M10 3a5 5 0 0 1 5 5c0 4-5 9-5 9s-5-5-5-9a5 5 0 0 1 5-5Z" /> : o.group === "search" ? <><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></> : <path d="M5 3h7l3 3v11H5zM12 3v3h3" />}
          </svg>
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {o.sub ? <span className={`w-fit truncate text-xs ${o.tone ? `rounded px-1.5 py-0.5 font-medium ${TONE[o.tone]}` : "text-zinc-500"}`}>{o.sub}</span> : null}
      </span>
    </div>
  );
}
