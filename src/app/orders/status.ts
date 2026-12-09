export const ORDER_STATUS: Record<string, { en: string; fr: string; tone: string }> = {
  pending_payment: { en: "Waiting for payment", fr: "En attente de paiement", tone: "bg-amber-50 text-amber-900" },
  pending_verification: { en: "Waiting for verification", fr: "En attente de vérification", tone: "bg-amber-50 text-amber-900" },
  confirmed: { en: "Booked", fr: "Réservé", tone: "bg-emerald-50 text-emerald-900" },
  partially_fulfilled: { en: "In progress", fr: "En cours", tone: "bg-emerald-50 text-emerald-900" },
  completed: { en: "Completed", fr: "Terminé", tone: "bg-zinc-100 text-zinc-700" },
  cancelled: { en: "Cancelled", fr: "Annulé", tone: "bg-zinc-100 text-zinc-700" },
};
