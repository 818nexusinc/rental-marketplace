import { formatCad, type Locale } from "@/modules/sharing/format";

/**
 * Transactional email content, English and French. Pure functions: no sending here.
 * Emails state facts about the order; they never call an order "insured".
 */

export type OrderKind = "rental" | "sale" | "giveaway";

export interface OrderFacts {
  orderNumber: string;
  kind: OrderKind;
  title: string;
  storeName: string;
  start?: string | null; // YYYY-MM-DD, rentals
  end?: string | null;
  totalCents: number;
}

export type EmailTemplate =
  | { template: "order_confirmed_customer"; order: OrderFacts; url: string }
  | { template: "order_confirmed_store"; order: OrderFacts; url: string }
  | { template: "request_received_store"; order: OrderFacts; url: string }
  | { template: "request_approved_customer"; order: OrderFacts; url: string; note?: string | null }
  | { template: "request_declined_customer"; order: OrderFacts; url: string; note?: string | null }
  | { template: "order_cancelled_customer"; order: OrderFacts; url: string; by: "customer" | "vendor"; refundCents: number; reason?: string | null }
  | { template: "order_cancelled_store"; order: OrderFacts; url: string; by: "customer" | "vendor"; refundCents: number; reason?: string | null }
  | { template: "giveaway_released"; order: OrderFacts; url: string; by: "giver" | "claimer"; toGiver: boolean }
  | { template: "certificate_reviewed_store"; storeName: string; decision: "verify" | "reject" | "revoke"; coverage: string; note?: string | null; url: string };

export interface RenderedEmail { subject: string; text: string; html: string }

interface Content { subject: string; heading: string; lines: string[]; cta: { label: string; url: string } }

function day(d: string, locale: Locale) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { weekday: "short", month: "long", day: "numeric", timeZone: "UTC" });
}

function what(o: OrderFacts, fr: boolean, locale: Locale): string {
  if (o.kind === "rental" && o.start && o.end) {
    return fr ? `${o.title}, du ${day(o.start, locale)} au ${day(o.end, locale)}` : `${o.title}, ${day(o.start, locale)} to ${day(o.end, locale)}`;
  }
  return o.title;
}

function content(e: EmailTemplate, locale: Locale): Content {
  const fr = locale === "fr-CA";
  const money = (c: number) => formatCad(c, locale);
  const viewOrder = fr ? "Voir la commande" : "View order";
  switch (e.template) {
    case "order_confirmed_customer": {
      const o = e.order;
      const lines = [what(o, fr, locale), fr ? `Boutique : ${o.storeName}` : `Store: ${o.storeName}`];
      if (o.kind === "giveaway") {
        lines.push(fr ? "C'est gratuit. Récupérez-le chez la personne qui donne; ses coordonnées de ramassage sont sur votre commande."
          : "It's free. Pick it up from the giver; the pick-up details are on your order.");
      } else {
        lines.push(fr ? `Payé : ${money(o.totalCents)}` : `Paid: ${money(o.totalCents)}`);
        lines.push(o.kind === "rental"
          ? (fr ? "Le dépôt remboursable, s'il y en a un, est retenu sur votre carte à la prise en charge, puis libéré au retour."
            : "Any refundable deposit is held on your card at pick-up and released after the return.")
          : (fr ? "Récupérez l'article à la boutique; les détails sont sur votre commande." : "Pick the item up from the store; the details are on your order."));
      }
      return {
        subject: o.kind === "giveaway" ? (fr ? `C'est à vous : ${o.title}` : `It's yours: ${o.title}`)
          : o.kind === "rental" ? (fr ? `Réservation confirmée : ${o.title}` : `Booking confirmed: ${o.title}`)
          : (fr ? `Achat confirmé : ${o.title}` : `Purchase confirmed: ${o.title}`),
        heading: fr ? `Commande ${o.orderNumber}` : `Order ${o.orderNumber}`,
        lines, cta: { label: viewOrder, url: e.url },
      };
    }
    case "order_confirmed_store": {
      const o = e.order;
      return {
        subject: o.kind === "giveaway" ? (fr ? `Quelqu'un veut votre don : ${o.title}` : `Someone claimed your giveaway: ${o.title}`)
          : o.kind === "rental" ? (fr ? `Nouvelle réservation : ${o.title}` : `New booking: ${o.title}`)
          : (fr ? `Nouvelle vente : ${o.title}` : `New sale: ${o.title}`),
        heading: fr ? `Commande ${o.orderNumber}` : `Order ${o.orderNumber}`,
        lines: [what(o, fr, locale),
          o.kind === "giveaway" ? (fr ? "Remettez-le quand la personne passe, puis marquez-le comme récupéré." : "Hand it over when they come by, then mark it picked up.")
            : (fr ? `Total payé par le client : ${money(o.totalCents)}. Vous êtes payé après la remise${o.kind === "rental" ? " et le retour" : ""}.`
              : `Customer paid ${money(o.totalCents)}. You're paid after the ${o.kind === "rental" ? "rental ends" : "pick-up"}.`)],
        cta: { label: fr ? "Ouvrir vos commandes" : "Open your orders", url: e.url },
      };
    }
    case "request_received_store": {
      const o = e.order;
      return {
        subject: fr ? `Demande de réservation : ${o.title}` : `Booking request: ${o.title}`,
        heading: fr ? "Répondez dans les 24 heures" : "Please answer within 24 hours",
        lines: [what(o, fr, locale), fr ? "Les dates sont retenues pour vous. Sans réponse en 24 heures, la demande expire."
          : "The dates are held for you. If you don't answer within 24 hours, the request expires."],
        cta: { label: fr ? "Accepter ou refuser" : "Approve or decline", url: e.url },
      };
    }
    case "request_approved_customer": {
      const o = e.order;
      const lines = [what(o, fr, locale), fr ? `Payez ${money(o.totalCents)} dans les 24 heures pour confirmer. Après, les dates sont libérées.`
        : `Pay ${money(o.totalCents)} within 24 hours to confirm. After that the dates are released.`];
      if (e.note) lines.push(fr ? `Message de la boutique : ${e.note}` : `Message from the store: ${e.note}`);
      return { subject: fr ? `Demande acceptée : ${o.title}` : `Request approved: ${o.title}`,
        heading: fr ? `${o.storeName} a accepté` : `${o.storeName} said yes`, lines, cta: { label: fr ? "Payer maintenant" : "Pay now", url: e.url } };
    }
    case "request_declined_customer": {
      const o = e.order;
      const lines = [what(o, fr, locale), fr ? "Rien ne vous a été facturé." : "You haven't been charged."];
      if (e.note) lines.push(fr ? `Message de la boutique : ${e.note}` : `Message from the store: ${e.note}`);
      return { subject: fr ? `Demande refusée : ${o.title}` : `Request declined: ${o.title}`,
        heading: fr ? `${o.storeName} ne peut pas cette fois` : `${o.storeName} can't this time`, lines, cta: { label: viewOrder, url: e.url } };
    }
    case "order_cancelled_customer": {
      const o = e.order;
      const lines = [what(o, fr, locale)];
      lines.push(e.by === "vendor" ? (fr ? "La boutique a annulé." : "The store cancelled.") : (fr ? "Vous avez annulé." : "You cancelled."));
      if (e.reason && e.by === "vendor") lines.push(fr ? `Raison : ${e.reason}` : `Reason: ${e.reason}`);
      lines.push(e.refundCents > 0
        ? (fr ? `Remboursement : ${money(e.refundCents)}, sur votre carte d'ici 5 à 10 jours ouvrables.` : `Refund: ${money(e.refundCents)}, back on your card within 5 to 10 business days.`)
        : (fr ? "Aucun remboursement selon la politique d'annulation." : "No refund under the cancellation policy."));
      return { subject: fr ? `Commande annulée : ${o.title}` : `Order cancelled: ${o.title}`, heading: fr ? `Commande ${o.orderNumber} annulée` : `Order ${o.orderNumber} cancelled`, lines, cta: { label: viewOrder, url: e.url } };
    }
    case "order_cancelled_store": {
      const o = e.order;
      const lines = [what(o, fr, locale), e.by === "customer" ? (fr ? "Le client a annulé. Les dates ou l'article sont de nouveau disponibles." : "The customer cancelled. The dates or item are available again.")
        : (fr ? "Vous avez annulé; le client est remboursé en entier." : "You cancelled; the customer gets a full refund.")];
      if (e.by === "customer" && e.refundCents < o.totalCents) {
        lines.push(fr ? "Annulation tardive : votre part du montant conservé vous est versée." : "Late cancellation: you're paid your share of the amount kept.");
      }
      return { subject: fr ? `Annulation : ${o.title}` : `Cancelled: ${o.title}`, heading: fr ? `Commande ${o.orderNumber} annulée` : `Order ${o.orderNumber} cancelled`, lines, cta: { label: fr ? "Ouvrir vos commandes" : "Open your orders", url: e.url } };
    }
    case "giveaway_released": {
      const o = e.order;
      const line = e.toGiver
        ? (fr ? "La personne a annulé sa demande. L'article est de nouveau offert." : "The claimer cancelled. The item is available again.")
        : (fr ? "La personne qui donne a libéré votre demande (rendez-vous manqué)." : "The giver released your claim (missed pick-up).");
      return { subject: fr ? `Don libéré : ${o.title}` : `Giveaway released: ${o.title}`, heading: o.title, lines: [line], cta: { label: viewOrder, url: e.url } };
    }
    case "certificate_reviewed_store": {
      const verdict = e.decision === "verify"
        ? (fr ? "Votre certificat d'assurance est vérifié. Votre boutique affiche maintenant le badge jusqu'à la fin de la police." : "Your insurance certificate is verified. Your store now shows the badge until the policy ends.")
        : e.decision === "reject"
          ? (fr ? "Nous n'avons pas pu accepter votre certificat d'assurance." : "We couldn't accept your insurance certificate.")
          : (fr ? "Nous avons retiré la vérification de votre certificat d'assurance." : "We removed the verification from your insurance certificate.");
      const lines = [verdict, `${fr ? "Couverture" : "Coverage"}: ${e.coverage}`];
      if (e.note) lines.push(fr ? `Note de notre équipe : ${e.note}` : `Note from our team: ${e.note}`);
      return { subject: e.decision === "verify" ? (fr ? "Certificat d'assurance vérifié" : "Insurance certificate verified") : (fr ? "Certificat d'assurance : action requise" : "Insurance certificate: action needed"),
        heading: e.storeName, lines, cta: { label: fr ? "Voir vos certificats" : "See your certificates", url: e.url } };
    }
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderEmail(e: EmailTemplate, locale: Locale, opts: { sandbox: boolean } = { sandbox: false }): RenderedEmail {
  const c = content(e, locale);
  const fr = locale === "fr-CA";
  const prefix = opts.sandbox ? (fr ? "[TEST] " : "[TEST] ") : "";
  const footer = fr ? "Vous recevez ce courriel à propos d'une commande sur notre place de marché." : "You're getting this email about an order on our marketplace.";
  const testNote = opts.sandbox ? (fr ? "Mode test : aucun argent réel." : "Test mode: no real money moved.") : null;
  const text = [c.heading, "", ...c.lines, "", `${c.cta.label}: ${c.cta.url}`, "", ...(testNote ? [testNote] : []), footer].join("\n");
  const html = `<!doctype html><html lang="${fr ? "fr" : "en"}"><body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${escape(c.heading)}</h1>
${c.lines.map((l) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${escape(l)}</p>`).join("\n")}
<p style="margin:20px 0"><a href="${escape(c.cta.url)}" style="background:#047857;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;display:inline-block">${escape(c.cta.label)}</a></p>
${testNote ? `<p style="font-size:13px;color:#92400e">${escape(testNote)}</p>` : ""}
<p style="font-size:12px;color:#71717a;margin-top:24px">${escape(footer)}</p>
</div></body></html>`;
  return { subject: prefix + c.subject, text, html };
}
