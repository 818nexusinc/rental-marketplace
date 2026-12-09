"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  return () => observer.disconnect();
}

/** Loading line for prerendered fallbacks: follows <html lang> once the header has set it. */
export function LoadingText({ en, fr }: { en: string; fr: string }) {
  const lang = useSyncExternalStore(subscribe, () => document.documentElement.lang, () => "en-CA");
  return <p className="text-zinc-500">{lang.startsWith("fr") ? fr : en}</p>;
}
