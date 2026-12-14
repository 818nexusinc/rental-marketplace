import { z } from "zod";

/** What the person is open to: renting it, buying it, or getting it for free. */
export const WANTS = ["rent", "buy", "free"] as const;
export type Want = (typeof WANTS)[number];

const dollars = z.string().trim().max(12).refine((s) => s === "" || /^\d{1,7}(\.\d{1,2})?$/.test(s.replace(/[$,\s]/g, "")), "Enter an amount like 40 or 40.50");
const day = z.string().trim().refine((s) => s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s), "Pick a date");

export const requestSchema = z.object({
  title: z.string().trim().min(3, "Say what you're looking for (3 to 80 characters)").max(80, "Keep it under 80 characters"),
  details: z.string().trim().max(1000, "Keep it under 1000 characters"),
  category: z.string().trim().max(60),
  wants: z.array(z.enum(WANTS)).min(1, "Pick at least one: rent, buy or free"),
  budget: dollars,
  from: day,
  to: day,
  city: z.string().trim().min(2, "Enter your town").max(60),
  postalCode: z.string().trim().max(7).refine((s) => /^[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d$/.test(s), "Enter a postal code like E1B 2C3"),
}).refine((v) => !(v.from && v.to && v.to < v.from), { path: ["to"], message: "The end date is before the start date" });

export type RequestInput = z.infer<typeof requestSchema>;

/** Budget in cents, or null when left blank. */
export function budgetCents(s: string): number | null {
  const clean = s.replace(/[$,\s]/g, "");
  return clean === "" ? null : Math.round(Number(clean) * 100);
}

/** The listing mode to start from when someone lists an item for a request: their first wish. */
export function modeForWants(wants: readonly string[]): "rent" | "sell" | "give" {
  if (wants.includes("rent")) return "rent";
  if (wants.includes("buy")) return "sell";
  return "give";
}

export const REQUEST_ERRORS: Record<string, [string, string]> = {
  rate_limited: ["That's a lot of requests today. Please try again tomorrow.", "Beaucoup de demandes aujourd'hui. Réessayez demain."],
  postal_code_invalid: ["Enter a postal code like E1B 2C3.", "Entrez un code postal comme E1B 2C3."],
  region_not_open: ["Requests are open in New Brunswick only for now.", "Les demandes sont offertes au Nouveau-Brunswick seulement pour l'instant."],
  category_invalid: ["Pick a category from the list.", "Choisissez une catégorie de la liste."],
  dates_invalid: ["Pick dates from today on.", "Choisissez des dates à partir d'aujourd'hui."],
  too_many_requests: ["You can have 5 open requests at a time. Close one you no longer need first.", "Vous pouvez avoir 5 demandes ouvertes à la fois. Fermez-en une d'abord."],
  contact_details_blocked: ["Leave out phone numbers, emails and links. People answer with a listing here, and you talk in the app.", "Retirez les numéros, courriels et liens. Les gens répondent avec une annonce ici, et vous échangez dans l'application."],
  account_suspended: ["Your account is suspended.", "Votre compte est suspendu."],
  request_not_found: ["We couldn't find that request.", "Demande introuvable."],
  request_closed: ["This request is no longer open.", "Cette demande n'est plus ouverte."],
  own_request: ["That's your own request.", "C'est votre propre demande."],
  listing_not_live: ["Only live listings can be offered.", "Seules les annonces en ligne peuvent être proposées."],
  too_many_offers: ["You've answered a lot of requests today. Try again tomorrow.", "Vous avez répondu à beaucoup de demandes aujourd'hui. Réessayez demain."],
  offer_declined: ["The person already said no to this listing.", "La personne a déjà refusé cette annonce."],
  not_authorized: ["Only the store's owner or a manager can do that.", "Seuls le propriétaire ou un gestionnaire peuvent faire cela."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

/** Maps a database error message to one of the codes above. */
export function requestErrorCode(message: string): string {
  return Object.keys(REQUEST_ERRORS).find((k) => k !== "failed" && message.includes(k)) ?? "failed";
}
