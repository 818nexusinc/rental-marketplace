"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Auto-save for forms: what people type is kept as a draft in this browser (never sent anywhere)
 * and offered back when they return, so a closed tab or a lost connection doesn't lose their work.
 * Passwords, files, hidden fields and anything marked data-nosave are never kept. A draft is
 * cleared when the form is sent, and drafts older than 14 days are dropped.
 */

const PREFIX = "rm-draft:";
const MAX_AGE_MS = 14 * 24 * 3600 * 1000;

type Values = Record<string, string | string[]>;
interface Draft { at: number; values: Values }

function savable(el: Element): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return false;
  if (!el.name || el.disabled || el.closest("[data-nosave]")) return false;
  if (el instanceof HTMLInputElement && ["password", "file", "hidden", "submit", "button", "reset", "image"].includes(el.type)) return false;
  return true;
}

function fields(root: HTMLElement) {
  return Array.from(root.querySelectorAll("input, select, textarea")).filter(savable);
}

/** Reads the form's current values (checkbox groups and multi-selects as lists). */
function snapshot(root: HTMLElement): Values {
  const out: Values = {};
  const lists = new Set<string>();
  for (const el of fields(root)) {
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      if (el.type === "checkbox") {
        lists.add(el.name);
        const cur = (out[el.name] as string[] | undefined) ?? [];
        if (el.checked) cur.push(el.value);
        out[el.name] = cur;
      } else if (el.checked) out[el.name] = el.value;
      else if (!(el.name in out)) out[el.name] = "";
    } else if (el instanceof HTMLSelectElement && el.multiple) {
      out[el.name] = Array.from(el.selectedOptions).map((o) => o.value);
    } else if (!(el.name in out)) {
      out[el.name] = el.value;
    }
  }
  return out;
}

/** Sets a value so React-controlled fields notice it too. */
function setNative(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

function setChecked(el: HTMLInputElement, checked: boolean) {
  if (el.checked === checked) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set?.call(el, checked);
  el.dispatchEvent(new Event("click", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function apply(root: HTMLElement, values: Values) {
  for (const el of fields(root)) {
    if (!(el.name in values)) continue;
    const v = values[el.name];
    if (el instanceof HTMLInputElement && el.type === "checkbox") setChecked(el, Array.isArray(v) ? v.includes(el.value) : v === el.value);
    else if (el instanceof HTMLInputElement && el.type === "radio") setChecked(el, v === el.value);
    else if (el instanceof HTMLSelectElement && el.multiple) for (const o of Array.from(el.options)) o.selected = Array.isArray(v) && v.includes(o.value);
    else if (typeof v === "string" && el.value !== v) setNative(el, v);
  }
}

function read(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!d || typeof d.at !== "number" || Date.now() - d.at > MAX_AGE_MS) { window.localStorage.removeItem(PREFIX + key); return null; }
    return d;
  } catch { return null; }
}
function write(key: string, values: Values) {
  try { window.localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), values } satisfies Draft)); return true; } catch { return false; }
}
function remove(key: string) {
  try { window.localStorage.removeItem(PREFIX + key); } catch { /* storage unavailable */ }
}

export type DraftState = "idle" | "saving" | "saved" | "restored" | "off";

/**
 * Watches the fields inside `root` and keeps a draft under `key`. On first load, a draft that
 * differs from what the form shows is put back, and `restoredAt` says when it was saved.
 */
export function useFormDraft(root: RefObject<HTMLElement | null>, key: string | undefined, resaveSignal?: string) {
  const [state, setState] = useState<DraftState>("idle");
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const initial = useRef<string>("");
  const timer = useRef<number | undefined>(undefined);

  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = () => {
      const el = root.current;
      if (!key || !el) return;
      const values = snapshot(el);
      if (JSON.stringify(values) === initial.current) { remove(key); setState("idle"); return; }
      if (write(key, values)) { setSavedAt(Date.now()); setState("saved"); } else setState("off");
    };
  });

  // Restore once, after the form has rendered its own starting values.
  useEffect(() => {
    const el = root.current;
    if (!key || !el) return;
    initial.current = JSON.stringify(snapshot(el));
    const d = read(key);
    const id = window.setTimeout(() => {
      if (d && JSON.stringify(d.values) !== initial.current) {
        apply(el, d.values);
        setRestoredAt(d.at);
        setState("restored");
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [key, root]);

  // Save shortly after each change; clear when the form is sent.
  useEffect(() => {
    const el = root.current;
    if (!key || !el) return;
    const onChange = (e: Event) => {
      if (!(e.target instanceof Element) || !savable(e.target)) return;
      setState("saving");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => saveRef.current(), 600);
    };
    const form = el instanceof HTMLFormElement ? el : el.closest("form") ?? el.querySelector("form");
    const onSubmit = () => { window.clearTimeout(timer.current); remove(key); };
    el.addEventListener("input", onChange);
    el.addEventListener("change", onChange);
    form?.addEventListener("submit", onSubmit);
    const flush = () => { if (document.visibilityState === "hidden") saveRef.current(); };
    document.addEventListener("visibilitychange", flush);
    return () => {
      el.removeEventListener("input", onChange);
      el.removeEventListener("change", onChange);
      form?.removeEventListener("submit", onSubmit);
      document.removeEventListener("visibilitychange", flush);
      window.clearTimeout(timer.current);
    };
  }, [key, root]);

  // The server sent the form back (e.g. with an error): keep what was typed as the draft again.
  useEffect(() => {
    if (!resaveSignal) return;
    const id = window.setTimeout(() => saveRef.current(), 0);
    return () => window.clearTimeout(id);
  }, [resaveSignal]);

  const discard = () => {
    if (!key) return;
    remove(key);
    const el = root.current;
    if (el && initial.current) apply(el, JSON.parse(initial.current) as Values);
    setRestoredAt(null);
    setState("idle");
  };

  return { state: key ? state : ("off" as DraftState), restoredAt, savedAt, discard };
}

function ago(at: number, fr: boolean) {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 1) return fr ? "à l'instant" : "just now";
  if (mins < 60) return fr ? `il y a ${mins} min` : `${mins} min ago`;
  const d = new Date(at);
  return d.toLocaleString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "Draft saved" status line, and the "we restored your draft" note with a Discard button. */
export function DraftStatus({ draft, fr }: { draft: ReturnType<typeof useFormDraft>; fr: boolean }) {
  if (draft.state === "off") return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" aria-live="polite">
      {draft.restoredAt ? (
        <span className="inline-flex flex-wrap items-center gap-2 rounded-lg bg-accent-soft px-3 py-1.5 text-ink">
          {fr ? `Brouillon repris (${ago(draft.restoredAt, fr)}).` : `We brought back your draft from ${ago(draft.restoredAt, fr)}.`}
          <button type="button" onClick={draft.discard} className="font-semibold underline">{fr ? "Recommencer" : "Start over"}</button>
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1.5 text-zinc-500">
        <span aria-hidden="true" className={`size-1.5 rounded-full ${draft.state === "saving" ? "animate-pulse bg-warn" : draft.state === "saved" || draft.state === "restored" ? "bg-kelp" : "bg-zinc-300"}`} />
        {draft.state === "saving" ? (fr ? "Enregistrement du brouillon…" : "Saving draft…")
          : draft.savedAt ? (fr ? `Brouillon enregistré sur cet appareil ${ago(draft.savedAt, fr)}` : `Draft saved on this device ${ago(draft.savedAt, fr)}`)
          : (fr ? "Vos changements sont gardés sur cet appareil" : "Your changes are kept on this device as you type")}
      </span>
    </div>
  );
}

/** Drop into any form to auto-save it: <FormDraft storageKey="store-terms" fr={fr} /> */
export function FormDraft({ storageKey, fr = false }: { storageKey: string; fr?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const form = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    form.current = anchor.current?.closest("form") ?? null;
    const id = window.setTimeout(() => setReady(true), 0);
    return () => window.clearTimeout(id);
  }, []);
  const draft = useFormDraft(form, ready ? storageKey : undefined);
  return <span ref={anchor} className="contents"><DraftStatus draft={draft} fr={fr} /></span>;
}
