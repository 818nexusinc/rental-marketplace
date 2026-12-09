import "server-only";
import type { Metadata } from "next";
import { requestLocale } from "@/lib/locale";

/**
 * `generateMetadata` for a page whose tab title follows the reader's language
 * (header switch cookie, then the browser). Only for pages that already render
 * request-time content, so reading the cookie doesn't block prerendering.
 */
export function localTitle(en: string, fr: string, extra: Omit<Metadata, "title"> = {}) {
  return async function generateMetadata(): Promise<Metadata> {
    const locale = await requestLocale();
    return { ...extra, title: locale === "fr-CA" ? fr : en };
  };
}
