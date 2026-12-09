import { z } from "zod";

export const messageSchema = z.string().trim().min(1, "Write a message.").max(2000, "Keep it under 2,000 characters.");
export const reportSchema = z.string().trim().min(1, "Say what happened.").max(500, "Keep it under 500 characters.");

export const MESSAGE_ERRORS: Record<string, { en: string; fr: string }> = {
  empty_message: { en: "Write a message first.", fr: "Écrivez d'abord un message." },
  too_long: { en: "Keep it under 2,000 characters.", fr: "Maximum 2 000 caractères." },
  rate_limited: { en: "That's a lot of messages in an hour. Please wait a little.", fr: "Beaucoup de messages en une heure. Patientez un peu." },
  conversation_closed: { en: "This conversation is closed: the order ended more than 30 days ago.", fr: "Cette conversation est fermée : la commande s'est terminée il y a plus de 30 jours." },
  not_allowed: { en: "Only the customer and the store can write here.", fr: "Seuls le client et la boutique peuvent écrire ici." },
  reason_required: { en: "Say what happened.", fr: "Dites ce qui s'est passé." },
  failed: { en: "Your message didn't send. Please try again.", fr: "Votre message n'est pas parti. Réessayez." },
};

export function messageError(raw: string): string {
  return Object.keys(MESSAGE_ERRORS).find((k) => raw.includes(k)) ?? "failed";
}

/** A short one-line preview for an email (no line breaks, at most 280 characters). */
export function preview(body: string, max = 280): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
