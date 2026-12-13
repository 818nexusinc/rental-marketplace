import type { ListingStatus } from "@/modules/listings/service";
import type { Locale } from "@/modules/sharing/format";

const STATUS: Record<ListingStatus, { en: string; fr: string; className: string }> = {
  draft: { en: "Draft", fr: "Brouillon", className: "bg-zinc-100 text-zinc-700" },
  pending_review: { en: "In review", fr: "En examen", className: "bg-amber-100 text-amber-900" },
  published: { en: "Live", fr: "En ligne", className: "bg-emerald-100 text-emerald-900" },
  paused: { en: "Paused", fr: "En pause", className: "bg-zinc-200 text-zinc-800" },
  rejected: { en: "Not approved", fr: "Non approuvé", className: "bg-red-100 text-red-800" },
  archived: { en: "Archived", fr: "Archivé", className: "bg-zinc-100 text-zinc-500" },
};

export function statusLabel(status: ListingStatus, locale: Locale): { label: string; className: string } {
  const s = STATUS[status];
  return { label: locale === "fr-CA" ? s.fr : s.en, className: s.className };
}

const SAVED: Record<string, { en: string; fr: string }> = {
  addons_saved: { en: "Add-ons saved. Renters can pick them when booking.", fr: "Options enregistrées. Les locataires peuvent les choisir en réservant." },
  addons_invalid: { en: "Check the add-ons: a name, a price in dollars and a maximum of 1 to 10.", fr: "Vérifiez les options : un nom, un prix en dollars et un maximum de 1 à 10." },
  contact_blocked: { en: "Not saved: remove phone numbers, emails, links and payment outside the app.", fr: "Non enregistré : retirez les numéros, courriels, liens et paiements hors de l'application." },
  extras_saved: { en: "Rental options saved. New bookings use them.", fr: "Options de location enregistrées. Les nouvelles réservations les utilisent." },
  extras_invalid: { en: "Check the rental options: prices in dollars, cleaning time 0–14 days, discounts 1–50% from 2 days.", fr: "Vérifiez les options : prix en dollars, entretien de 0 à 14 jours, rabais de 1 à 50 % dès 2 jours." },
  not_allowed: { en: "Only the store's owner or a manager can change this.", fr: "Seuls le propriétaire ou un gestionnaire peuvent modifier ceci." },
  published: { en: "Your listing is live. Share it below so your followers can see it.", fr: "Votre annonce est en ligne. Partagez-la ci-dessous pour que vos abonnés la voient." },
  pending_review: {
    en: "Saved. Our team checks items in this category before they go live, usually within a day.",
    fr: "Enregistré. Notre équipe vérifie les articles de cette catégorie avant leur mise en ligne, habituellement en moins d'une journée.",
  },
  draft: { en: "Saved as a draft. Publish it when you're ready.", fr: "Enregistré comme brouillon. Publiez-le quand vous serez prêt." },
  paused: { en: "Paused. It's hidden until you resume it.", fr: "En pause. L'annonce est masquée jusqu'à ce que vous la réactiviez." },
  archived: { en: "Listing archived.", fr: "Annonce archivée." },
  error: { en: "That didn't work. Please try again.", fr: "Ça n'a pas fonctionné. Veuillez réessayer." },
};

export function savedMessage(key: string | undefined, locale: Locale): string | null {
  const m = key ? SAVED[key] : undefined;
  return m ? (locale === "fr-CA" ? m.fr : m.en) : null;
}
