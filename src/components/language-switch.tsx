"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { setLanguage } from "@/app/language/actions";
import type { Locale } from "@/modules/sharing/format";

/** "Français" on English pages, "English" on French pages. Returns to the same page. */
export function LanguageSwitch({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const toFr = locale !== "fr-CA";
  return (
    <form action={setLanguage}>
      <input type="hidden" name="lang" value={toFr ? "fr" : "en"} />
      <input type="hidden" name="back" value={qs ? `${path}?${qs}` : path} />
      <button type="submit" lang={toFr ? "fr" : "en"} aria-label={toFr ? "Français" : "English"}
        className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-ink transition-colors hover:bg-fog">
        {compact ? (toFr ? "FR" : "EN") : toFr ? "Français" : "English"}
      </button>
    </form>
  );
}
