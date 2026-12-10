/**
 * Spots messages that share contact details or ask to pay outside the platform, so the app can
 * show a safety note beside them. Informational only: nothing is blocked. Keep the payment
 * pattern in step with app.asks_off_platform_payment (migration 0049).
 */
const PAYMENT = /(e-?transfer|interac|virement|venmo|zelle|cash ?app|paypal|western union|moneygram|wire transfer|bitcoin|crypto|gift ?cards?|cartes?-cadeaux|cash only|comptant seulement|pay (me )?(in )?cash|payer (en )?comptant)/i;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export type MessageFlag = "payment" | "contact";

export function messageFlags(body: string): MessageFlag[] {
  const flags: MessageFlag[] = [];
  if (PAYMENT.test(body)) flags.push("payment");
  if (PHONE.test(body) || EMAIL.test(body)) flags.push("contact");
  return flags;
}

export function flagNote(flags: MessageFlag[], fr: boolean): string | null {
  if (flags.includes("payment")) {
    return fr
      ? "Attention : payez seulement sur la plateforme. Un paiement en dehors (virement, comptant, applications) n'a ni dépôt, ni remboursement, ni aide de notre équipe."
      : "Heads-up: only pay on the platform. Payments outside it (e-transfer, cash, payment apps) have no deposit, refund or help from our team.";
  }
  if (flags.includes("contact")) {
    return fr ? "Gardez la conversation ici : elle nous aide à vous aider en cas de problème." : "Keep the conversation here: it helps us help you if something goes wrong.";
  }
  return null;
}
