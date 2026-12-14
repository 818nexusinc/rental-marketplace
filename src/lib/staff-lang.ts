import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";

/**
 * Language for the staff and AI agents areas: the language switch, else the account's saved
 * language, else the browser's. Cached per request so every component on the page agrees.
 */
export const staffFr = cache(async (): Promise<boolean> => {
  const user = await getCurrentUser().catch(() => null);
  return (await requestLocale(null, user?.locale)) === "fr-CA";
});

/** `t("English", "Français")` for the current language. */
export type T = (en: string, fr: string) => string;
export const picker = (fr: boolean): T => (en, frText) => (fr ? frText : en);

/** The picker for this request. */
export async function staffT(): Promise<{ fr: boolean; t: T }> {
  const fr = await staffFr();
  return { fr, t: picker(fr) };
}
