import { CONVERSATION_TEXT_RULE, noContact } from "@/modules/messages/safety";
import { z } from "zod";

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1, "Choose 1 to 5 stars.").max(5, "Choose 1 to 5 stars."),
  body: z.string().trim().max(2000, "Keep it under 2,000 characters.").refine(noContact(true), CONVERSATION_TEXT_RULE).default(""),
});

export const replySchema = z.string().trim().min(1, "Write a reply.").max(1000, "Keep it under 1,000 characters.").refine(noContact(true), CONVERSATION_TEXT_RULE);

export const REVIEW_ERRORS: Record<string, { en: string; fr: string }> = {
  not_completed: { en: "You can review once the order is complete.", fr: "Vous pourrez donner un avis une fois la commande terminée." },
  already_reviewed: { en: "You already reviewed this order.", fr: "Vous avez déjà donné un avis sur cette commande." },
  too_late: { en: "Reviews close 60 days after the order.", fr: "Les avis ferment 60 jours après la commande." },
  not_your_order: { en: "Only the customer can review this order.", fr: "Seul le client peut donner un avis sur cette commande." },
  invalid_rating: { en: "Choose 1 to 5 stars.", fr: "Choisissez de 1 à 5 étoiles." },
  failed: { en: "Your review didn't save. Please try again.", fr: "Votre avis n'a pas été enregistré. Réessayez." },
};

/** "★★★★☆" for a whole rating; screen readers get the label instead. */
export const stars = (n: number) => "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n));

export function ratingLabel(avg: number, count: number, fr: boolean): string {
  const a = avg.toLocaleString(fr ? "fr-CA" : "en-CA", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return fr ? `${a} sur 5 (${count} avis)` : `${a} out of 5 (${count} review${count === 1 ? "" : "s"})`;
}
