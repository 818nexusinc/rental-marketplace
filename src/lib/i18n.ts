import type { Locale } from "@/modules/sharing/format";

/** `t("Save", "Enregistrer")`: picks the French text on French pages. */
export function translator(locale: Locale | boolean) {
  const fr = locale === true || locale === "fr-CA";
  return (en: string, frText: string) => (fr ? frText : en);
}

/**
 * French for messages produced in English by shared validation and services (schemas, RPC
 * error maps). Unknown messages stay in English rather than showing nothing.
 */
const FR_MESSAGES: Record<string, string> = {
  "Remove phone numbers, emails, links and payment outside the app. All contact stays in the app.": "Retirez les numéros de téléphone, courriels, liens et paiements hors de l'application. Tous les échanges restent dans l'application.",
  "Remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.": "Retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application.",
  // store set-up
  "Choose rent, sell or both": "Choisissez louer, vendre ou les deux",
  "Enter a store name": "Entrez un nom de boutique",
  "Enter a valid postal code, like E1C 4B6": "Entrez un code postal valide, par exemple E1C 4B6",
  "Enter the city or town": "Entrez la ville ou le village",
  "Enter the registered business name": "Entrez la raison sociale de l'entreprise",
  "Enter the street address": "Entrez l'adresse municipale",
  "How far will you deliver, in km?": "Jusqu'à quelle distance livrez-vous, en km?",
  "New Brunswick postal codes start with E": "Les codes postaux du Nouveau-Brunswick commencent par E",
  "Please sign in again.": "Veuillez vous reconnecter.",
  "That store link is taken. Try another.": "Ce lien de boutique est déjà pris. Essayez-en un autre.",
  "The pilot is open in New Brunswick only": "Le projet pilote est offert au Nouveau-Brunswick seulement",
  "The pilot is open in New Brunswick only.": "Le projet pilote est offert au Nouveau-Brunswick seulement.",
  "Use 3 to 40 letters, numbers or dashes": "Utilisez de 3 à 40 lettres, chiffres ou tirets",
  "You can own up to 3 stores during the pilot.": "Vous pouvez avoir jusqu'à 3 boutiques pendant le projet pilote.",
  "Something went wrong saving your store. Please try again.": "Un problème est survenu lors de l'enregistrement de votre boutique. Veuillez réessayer.",
  // listings
  "A giveaway can't also be rented": "Un don ne peut pas aussi être loué",
  "A giveaway is free: untick rent and sell, or untick give away": "Un don est gratuit : décochez louer et vendre, ou décochez donner",
  "A week should cost no more than 7 days": "Une semaine ne devrait pas coûter plus que 7 jours",
  "Add a pickup location to your store first.": "Ajoutez d'abord un lieu de cueillette à votre boutique.",
  "Add at least one photo before publishing": "Ajoutez au moins une photo avant de publier",
  "At least 1": "Au moins 1",
  "Choose a category": "Choisissez une catégorie",
  "Choose rent, sell or both, or give it away": "Choisissez louer, vendre ou les deux, ou donnez-le",
  "Enter a number from 1 to 999": "Entrez un nombre de 1 à 999",
  "Enter a price per day": "Entrez un prix par jour",
  "Enter a price": "Entrez un prix",
  "Enter a daily price like 25 or 25.50": "Entrez un prix par jour, par exemple 25 ou 25,50",
  "Enter a weekly price like 25 or 25.50": "Entrez un prix par semaine, par exemple 25 ou 25,50",
  "Enter a deposit like 25 or 25.50": "Entrez un dépôt, par exemple 25 ou 25,50",
  "Enter a price like 25 or 25.50": "Entrez un prix, par exemple 25 ou 25,50",
  "Give your item a short name": "Donnez un nom court à votre article",
  "How many do you have?": "Combien en avez-vous?",
  "Only the store's owner or a manager can do that.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent faire cela.",
  "Some units are already booked. Keep at least that many.": "Certaines unités sont déjà réservées. Gardez-en au moins autant.",
  "This category doesn't allow that yet": "Cette catégorie ne le permet pas encore",
  "This listing can no longer be changed.": "Cette annonce ne peut plus être modifiée.",
  "Upload the photos again": "Téléversez les photos de nouveau",
  "We couldn't find that listing.": "Nous n'avons pas trouvé cette annonce.",
  "Your store isn't active, so listings can't go live yet.": "Votre boutique n'est pas active; les annonces ne peuvent pas encore être mises en ligne.",
  "Up to 10 photos": "Jusqu'à 10 photos",
  "Something went wrong saving your listing. Please try again.": "Un problème est survenu lors de l'enregistrement de votre annonce. Veuillez réessayer.",
  "Something went wrong. Please try again.": "Un problème est survenu. Veuillez réessayer.",
  "That photo didn't upload. Please try again.": "Cette photo n'a pas été téléversée. Veuillez réessayer.",
  "Choose a photo.": "Choisissez une photo.",
  "That photo is too large. Try a smaller one.": "Cette photo est trop grande. Essayez-en une plus petite.",
  "Only the store's owner or a manager can add photos.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent ajouter des photos.",
  "Use a JPEG, PNG or WebP photo.": "Utilisez une photo JPEG, PNG ou WebP.",
  "Only the store's owner or a manager can edit listings.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent modifier les annonces.",
  "Only the store's owner or a manager can use the assistant.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent utiliser l'assistant.",
  "The listing assistant isn't switched on yet.": "L'assistant d'annonce n'est pas encore activé.",
  "Add a photo or a few words about the item first.": "Ajoutez d'abord une photo ou quelques mots sur l'article.",
  "You've used today's 20 drafts. You can still fill the form yourself.": "Vous avez utilisé vos 20 ébauches d'aujourd'hui. Vous pouvez toujours remplir le formulaire vous-même.",
  "The assistant couldn't draft this one. Please fill the form yourself.": "L'assistant n'a pas pu rédiger celle-ci. Veuillez remplir le formulaire vous-même.",
  "The assistant is busy. Try again in a minute.": "L'assistant est occupé. Réessayez dans une minute.",
  "The assistant didn't answer. Please try again or fill the form yourself.": "L'assistant n'a pas répondu. Réessayez ou remplissez le formulaire vous-même.",
  "Enter the name people see": "Entrez le nom affiché",
  // delivery
  "Set a delivery fee (0 for free delivery).": "Indiquez des frais de livraison (0 pour la livraison gratuite).",
  "List the towns you deliver to, or a distance.": "Indiquez les localités où vous livrez, ou une distance.",
  "Only the store's owner or a manager can change delivery.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent modifier la livraison.",
  "Delivery settings didn't save. Please try again.": "Les réglages de livraison n'ont pas été enregistrés. Veuillez réessayer.",
  // insurance certificates
  "Pick a date.": "Choisissez une date.",
  "Pick the type of coverage.": "Choisissez le type de couverture.",
  "Enter the name on the policy.": "Entrez le nom inscrit sur la police.",
  "Enter the insurance company.": "Entrez la compagnie d'assurance.",
  "Enter the policy number.": "Entrez le numéro de police.",
  "The end date must be after the start date.": "La date de fin doit suivre la date de début.",
  "Enter the limit in dollars, or leave it blank.": "Entrez la limite en dollars, ou laissez vide.",
  "This certificate has already ended. Upload your current one.": "Ce certificat est déjà expiré. Téléversez votre certificat actuel.",
  "Choose the certificate file.": "Choisissez le fichier du certificat.",
  "That file is over 2.5 MB. Try a smaller scan or a PDF.": "Ce fichier dépasse 2,5 Mo. Essayez un balayage plus petit ou un PDF.",
  "Upload a PDF, JPEG, PNG or WebP file.": "Téléversez un fichier PDF, JPEG, PNG ou WebP.",
  "The file didn't upload. Please try again.": "Le fichier n'a pas été téléversé. Veuillez réessayer.",
  "Only the store's owner or a manager can upload certificates.": "Seuls le propriétaire ou un gestionnaire de la boutique peuvent téléverser des certificats.",
  "You already have 3 certificates waiting for review. We'll check those first.": "Vous avez déjà 3 certificats en attente d'examen. Nous les vérifierons d'abord.",
  "Fill in the name, insurer and policy number.": "Remplissez le nom, l'assureur et le numéro de police.",
  "The certificate didn't save. Please try again.": "Le certificat n'a pas été enregistré. Veuillez réessayer.",
  // condition photos
  "Only the store's team can add condition photos.": "Seule l'équipe de la boutique peut ajouter des photos d'état.",
  "Up to 12 photos per stage.": "Jusqu'à 12 photos par étape.",
  "Photos for this step can't be added any more.": "On ne peut plus ajouter de photos pour cette étape.",
  "Only the renter on this order can add these photos.": "Seul le locataire de cette commande peut ajouter ces photos.",
  "That photo didn't save. Please try again.": "Cette photo n'a pas été enregistrée. Veuillez réessayer.",
};

export function frMessage(message: string, locale: Locale | boolean): string {
  const fr = locale === true || locale === "fr-CA";
  return fr ? FR_MESSAGES[message] ?? message : message;
}

/** Translates every message in a zod `fieldErrors` object. */
export function frFieldErrors<T extends Record<string, string[] | undefined>>(errors: T, locale: Locale | boolean): T {
  const out: Record<string, string[] | undefined> = {};
  for (const [k, v] of Object.entries(errors)) out[k] = v?.map((m) => frMessage(m, locale));
  return out as T;
}

