"use client";

import { useState } from "react";

/** Fills the form's lat/lng with the visitor's location (rounded to ~1 km) and submits it. */
export function UseMyLocation({ label, busyLabel, deniedLabel }: { label: string; busyLabel: string; deniedLabel: string }) {
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");
  return (
    <span className="flex items-center gap-2">
      <button type="button" className="text-sm text-emerald-800 underline disabled:opacity-60" disabled={state === "busy"}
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
        {state === "busy" ? busyLabel : label}
      </button>
      {state === "denied" ? <span role="status" className="text-xs text-zinc-500">{deniedLabel}</span> : null}
    </span>
  );
}
