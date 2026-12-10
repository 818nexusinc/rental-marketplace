import type { Conversation, Message } from "@/modules/messages/messages";
import { flagNote, messageFlags } from "@/modules/messages/safety";
import { MessageForm, ReportConversationForm } from "./message-forms";

function time(iso: string, fr: boolean) {
  return new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** The customer-store conversation on an order, seen from either side. */
export function OrderConversation({ conversation: c, messages, fr }: { conversation: Conversation; messages: Message[]; fr: boolean }) {
  const other = c.side === "customer" ? c.store_name : (c.customer_name ?? (fr ? "Le client" : "The customer"));
  const label = (m: Message) => m.author_side === c.side
    ? (c.side === "store" ? (fr ? "Votre boutique" : "Your store") : (fr ? "Vous" : "You"))
    : other;
  return (
    <section id="messages" aria-labelledby="messages-heading" className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
      <h2 id="messages-heading" className="font-semibold text-zinc-900">{fr ? `Messages avec ${other}` : `Messages with ${other}`}</h2>
      {messages.length === 0 ? (
        <p className="text-sm text-zinc-600">{c.side === "customer"
          ? (fr ? "Écrivez à la boutique pour convenir de l'heure de ramassage ou poser une question." : "Write to the store to agree on a pick-up time or ask a question.")
          : (fr ? "Écrivez au client pour convenir de l'heure." : "Write to the customer to agree on a time.")}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {messages.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.author_side === c.side ? "self-end bg-emerald-50 text-emerald-950" : "self-start bg-zinc-100 text-zinc-900"}`}>
              <p className="text-xs text-zinc-500">{label(m)} · {time(m.created_at, fr)}{m.automation_id ? (fr ? " · message automatique" : " · automatic message") : ""}</p>
              <p className="whitespace-pre-line break-words">{m.body}</p>
              {(() => { const note = flagNote(messageFlags(m.body), fr); return note ? <p role="note" className="mt-1 rounded bg-warn-soft px-2 py-1 text-xs text-warn">{note}</p> : null; })()}
            </li>
          ))}
        </ol>
      )}
      {c.is_open ? <MessageForm conversation={c.vendor_order_id} fr={fr} /> : (
        <p className="text-sm text-zinc-600">{fr ? "Conversation fermée : la commande s'est terminée il y a plus de 30 jours." : "Conversation closed: the order ended more than 30 days ago."}</p>
      )}
      <p className="text-xs text-zinc-500">{fr
        ? "Payez toujours sur la plateforme. Un paiement en dehors n'a ni dépôt protégé ni remboursement. Notre équipe peut lire cette conversation si un problème est signalé."
        : "Always pay on the platform. A payment outside it has no protected deposit and no refund. Our team can read this conversation if a problem is reported."}</p>
      <ReportConversationForm conversation={c.vendor_order_id} fr={fr} />
    </section>
  );
}
