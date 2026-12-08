export type Locale = "en-CA" | "fr-CA";

export function formatCad(cents: number, locale: Locale = "en-CA"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "CAD" }).format(cents / 100);
}

export function pickLocale(acceptLanguage: string | null | undefined, langParam?: string | null): Locale {
  if (langParam === "fr") return "fr-CA";
  if (langParam === "en") return "en-CA";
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
