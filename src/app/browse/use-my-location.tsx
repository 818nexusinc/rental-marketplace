"use client";

import { useState } from "react";

/** Fills the form's lat/lng with the visitor's location (rounded to ~1 km) and submits it. */
export function UseMyLocation({ label, busyLabel, deniedLabel }: { label: string; busyLabel: string; deniedLabel: string }) {
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");
  return (
    <span className="flex items-center gap-2">
      <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60" disabled={state === "busy"}
        onClick={(e) => {
          const form = e.currentTarget.form;
          if (!form || !("geolocation" in navigator)) { setState("denied"); return; }
          setState("busy");
          navigator.geolocation.getCurrentPosition((pos) => {
            const set = (name: string, v: string) => { const el = form.elements.namedItem(name) as HTMLInputElement | null; if (el) el.value = v; };
            set("lat", (Math.round(pos.coords.latitude * 100) / 100).toString());
            set("lng", (Math.round(pos.coords.longitude * 100) / 100).toString());
            set("near", "");
            form.requestSubmit();
          }, () => setState("denied"), { maximumAge: 600_000, timeout: 10_000 });
        }}>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 ${state === "busy" ? "animate-spin" : ""}`} aria-hidden="true"><circle cx="10" cy="10" r="3" fill="currentColor" /><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={state === "busy" ? "10 6" : undefined} /></svg>
        {state === "busy" ? busyLabel : label}
      </button>
      {state === "denied" ? <span role="status" className="text-sm text-zinc-600">{deniedLabel}</span> : null}
    </span>
  );
}
