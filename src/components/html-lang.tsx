"use client";

import { useEffect } from "react";
import type { Locale } from "@/modules/sharing/format";

/**
 * The root layout is prerendered with lang="en-CA"; the header (which knows the
 * reader's language) corrects it so screen readers and translators read French pages as French.
 */
export function HtmlLang({ locale }: { locale: Locale }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
