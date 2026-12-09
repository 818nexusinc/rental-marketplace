import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, pickLocale, type Locale } from "@/modules/sharing/format";

/**
 * Language for a page anyone can open (signed in or not): ?lang, then the header switch's
 * cookie, then the browser. Signed-in pages use `user.locale`; the switch keeps both in step.
 */
export async function requestLocale(langParam?: string | string[] | null, accountLocale?: Locale | null): Promise<Locale> {
  const param = typeof langParam === "string" ? langParam : null;
  const [h, c] = await Promise.all([headers(), cookies()]);
  // No switch used in this browser yet: a signed-in person's saved language comes next.
  const chosen = c.get(LANG_COOKIE)?.value ?? (accountLocale ? (accountLocale === "fr-CA" ? "fr" : "en") : null);
  return pickLocale(h.get("accept-language"), param, chosen);
}
