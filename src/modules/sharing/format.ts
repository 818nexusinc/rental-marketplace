export type Locale = "en-CA" | "fr-CA";

export function formatCad(cents: number, locale: Locale = "en-CA"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "CAD" }).format(cents / 100);
}

/** Cookie set by the header's language switch ("en" or "fr"). */
export const LANG_COOKIE = "lang";

/**
 * Site language: an explicit ?lang=fr|en wins (shared links), then the language the person
 * chose with the header switch (cookie), then the browser's first language.
 */
export function pickLocale(acceptLanguage: string | null | undefined, langParam?: string | null, langCookie?: string | null): Locale {
  if (langParam === "fr") return "fr-CA";
  if (langParam === "en") return "en-CA";
  if (langCookie === "fr") return "fr-CA";
  if (langCookie === "en") return "en-CA";
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("fr") ? "fr-CA" : "en-CA";
}

const BADGE_LABELS: Record<string, { en: string; fr: string }> = {
  email: { en: "Email verified", fr: "Courriel vérifié" },
  phone: { en: "Phone verified", fr: "Téléphone vérifié" },
  identity_document: { en: "ID verified", fr: "Identité vérifiée" },
  business: { en: "Business verified", fr: "Entreprise vérifiée" },
  payout_account: { en: "Payout account verified", fr: "Compte de paiement vérifié" },
  insurance: { en: "Insurance certificate verified", fr: "Certificat d'assurance vérifié" },
};

/** Labels for public badges. Address and category approvals are never shown publicly. */
export function badgeLabels(kinds: string[], locale: Locale): string[] {
  return kinds.filter((k) => k in BADGE_LABELS).map((k) => (locale === "fr-CA" ? BADGE_LABELS[k].fr : BADGE_LABELS[k].en));
}

/** A giveaway is a sale offer at $0: free, pick-up only. */
export function isGiveaway(l: { sale_price_cents: number | null }): boolean {
  return l.sale_price_cents === 0;
}

/** "Rent $10/day · Buy $40", or "Free (giveaway)", for cards and listing headers. */
export function offerLabels(l: { daily_rate_cents: number | null; sale_price_cents: number | null }, locale: Locale, short = false): string {
  const fr = locale === "fr-CA";
  const parts: string[] = [];
  if (l.daily_rate_cents != null) {
    parts.push(short ? `${formatCad(l.daily_rate_cents, locale)}${fr ? "/jour" : "/day"}`
      : fr ? `Location ${formatCad(l.daily_rate_cents, locale)}/jour` : `Rent ${formatCad(l.daily_rate_cents, locale)}/day`);
  }
  if (l.sale_price_cents === 0) parts.push(fr ? "Gratuit (à donner)" : "Free (giveaway)");
  else if (l.sale_price_cents != null) parts.push(fr ? `Achat ${formatCad(l.sale_price_cents, locale)}` : `Buy ${formatCad(l.sale_price_cents, locale)}`);
  return parts.join(" · ");
}
