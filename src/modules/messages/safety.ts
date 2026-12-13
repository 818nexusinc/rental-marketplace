/**
 * Contact details and off-platform payment are not allowed in anything another person or the
 * public reads (founder decision 2026-12-10). The database refuses such text
 * (app.contact_violations, migration 0059); this mirror gives people a clear message before
 * they send, and is kept in step with the same test cases.
 *
 * strict = conversations (messages, quotes, returns, reviews, ratings, inspection notes,
 * automatic messages); public = listing text, store name and bio, display names.
 */
export type ContactKind = "email" | "phone" | "link" | "contact" | "payment";

const NUM = "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|zéro|un|deux|trois|quatre|cinq|sept|huit|neuf)";
// \b doesn't see accented letters as word characters, so use explicit boundaries.
const B = "(?<![\\p{L}\\p{N}_])";
const E = "(?![\\p{L}\\p{N}_])";
const re = (s: string) => new RegExp(s, "iu");

const EMAIL = re("[a-z0-9._%+-]+@[a-z0-9-]+(\\.[a-z0-9-]+)*\\.[a-z]{2,}");
const EMAIL_SPELLED = re(`[a-z0-9._%+-]+(\\s+|\\s*[\\[(]\\s*)(at|arobase)(\\s+|\\s*[\\])]\\s*)[a-z0-9-]+(\\s+|\\s*[\\[(]\\s*)(dot|point)(\\s+|\\s*[\\])]\\s*)(com|ca|net|org|fr|info)${E}`);
const MAIL_PROVIDER = re(`${B}(gmail|hotmail|outlook|yahoo|icloud|protonmail|sympatico)${E}`);
const PHONE_LONG = /(\d[\s.()/-]{0,3}){9,}\d/u;
const PHONE_LOCAL = /(^|[^\d$.,])\d{3}[\s.-]\d{4}($|[^\d])/u;
const PHONE_SPELLED = re(`(${NUM}[\\s,.-]+){6,}${NUM}${E}`);
const LINK = re("(https?://|www\\.)\\S+");
const BARE_DOMAIN = re(`${B}[a-z0-9-]{2,}\\.(com|ca|net|org|io|ly|me|app|co|link|page|site)${E}`);
const CONTACT = [
  re(`${B}(whats\\s?app|telegram|snap\\s?chat|wechat|viber|kik|messenger)${E}`),
  re(`${B}(call|text|txt|phone|ring|email|e-mail|mail|dm)\\s+me${E}`),
  re(`${B}my\\s+(cell|phone|number|email|e-mail|insta|instagram|facebook|fb)${E}`),
  re(`${B}(appel(le|ez)|texte(z)?|écri(s|vez))[\\s-]moi${E}`),
  re(`${B}mon\\s+(numéro|numero|cellulaire|cell|courriel|insta|facebook)${E}`),
  re("(^|\\s)@[a-z0-9_.]{3,}"),
];
const PAYMENT = re("(e-?transfer|interac|virement|venmo|zelle|cash ?app|paypal|western union|moneygram|wire transfer|bitcoin|crypto|gift ?cards?|cartes?-cadeaux|cash only|comptant seulement|pay (me )?(in )?cash|payer (en )?comptant)");

export function contactViolations(text: string, strict: boolean): ContactKind[] {
  const t = (text ?? "").toLowerCase();
  if (!t) return [];
  const out: ContactKind[] = [];
  if (EMAIL.test(t) || EMAIL_SPELLED.test(t) || (strict && MAIL_PROVIDER.test(t))) out.push("email");
  const digits = t.replace(/\d{4}-\d{1,2}-\d{1,2}/g, " ").replace(/\d{1,2}[:h]\d{2}/g, " ");
  if (PHONE_LONG.test(digits) || PHONE_LOCAL.test(digits) || (strict && PHONE_SPELLED.test(t))) out.push("phone");
  if (LINK.test(t) || (strict && BARE_DOMAIN.test(t))) out.push("link");
  if (strict && CONTACT.some((r) => r.test(t))) out.push("contact");
  if (PAYMENT.test(t)) out.push("payment");
  return out;
}

const KIND_TEXT: Record<ContactKind, [string, string]> = {
  email: ["an email address", "une adresse courriel"],
  phone: ["a phone number", "un numéro de téléphone"],
  link: ["a link to another site", "un lien vers un autre site"],
  contact: ["a way to reach someone outside the app", "un moyen de joindre quelqu'un hors de l'application"],
  payment: ["paying outside the app", "un paiement hors de l'application"],
};

/** Why the text was refused, in plain words. */
export function blockedMessage(kinds: string[], fr: boolean): string {
  const known = kinds.filter((k): k is ContactKind => k in KIND_TEXT);
  const list = (known.length ? known : (["contact"] as ContactKind[])).map((k) => KIND_TEXT[k][fr ? 1 : 0]);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} ${fr ? "et" : "and"} ${list[list.length - 1]}` : list[0];
  return fr
    ? `Pas envoyé : le texte contient ${joined}. Pour votre sécurité, tous les échanges et paiements restent dans l'application. Retirez-le et réessayez.`
    : `Not sent: it includes ${joined}. To keep everyone safe, all contact and payment stays in the app. Remove it and try again.`;
}

/** Reads the database's refusal (error message 'contact_details_blocked', details = kinds). */
export function blockedKinds(error: { message?: string; details?: string | null } | null | undefined): ContactKind[] | null {
  if (!error?.message?.includes("contact_details_blocked")) return null;
  return (error.details ?? "").split(",").filter((k): k is ContactKind => k in KIND_TEXT);
}

// Kept for the note beside older messages sent before blocking was switched on.
export type MessageFlag = "payment" | "contact";
export function messageFlags(body: string): MessageFlag[] {
  const k = contactViolations(body, true);
  const flags: MessageFlag[] = [];
  if (k.includes("payment")) flags.push("payment");
  if (k.some((x) => x !== "payment")) flags.push("contact");
  return flags;
}
export function flagNote(flags: MessageFlag[], fr: boolean): string | null {
  if (flags.includes("payment")) {
    return fr
      ? "Attention : payez seulement sur la plateforme. Un paiement en dehors n'a ni dépôt, ni remboursement, ni aide de notre équipe."
      : "Heads-up: only pay on the platform. Payments outside it have no deposit, refund or help from our team.";
  }
  if (flags.includes("contact")) return fr ? "Gardez la conversation ici." : "Keep the conversation here.";
  return null;
}

/** Zod refinement message for public text fields (listing, store, names). */
export const PUBLIC_TEXT_RULE = "Remove phone numbers, emails, links and payment outside the app. All contact stays in the app.";
/** Zod refinement message for conversation fields (reviews, replies, notes). */
export const CONVERSATION_TEXT_RULE = "Remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.";
export const noContact = (strict: boolean) => (v: string) => contactViolations(v, strict).length === 0;
