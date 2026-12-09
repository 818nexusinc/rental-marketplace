"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { setLanguage } from "@/app/language/actions";
import type { Locale } from "@/modules/sharing/format";

/** "Français" on English pages, "English" on French pages. Returns to the same page. */
export function LanguageSwitch({ locale }: { locale: Locale }) {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const toFr = locale !== "fr-CA";
  return (
    <form action={setLanguage}>
      <input type="hidden" name="lang" value={toFr ? "fr" : "en"} />
      <input type="hidden" name="back" value={qs ? `${path}?${qs}` : path} />
      <button type="submit" lang={toFr ? "fr" : "en"} className="inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-white px-3 text-sm font-bold text-ink transition-colors hover:bg-give">
        {toFr ? "Français" : "English"}
      </button>
    </form>
  );
}
