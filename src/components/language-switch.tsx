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
      <button type="submit" lang={toFr ? "fr" : "en"} className="text-sm text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline">
        {toFr ? "Français" : "English"}
      </button>
    </form>
  );
}
