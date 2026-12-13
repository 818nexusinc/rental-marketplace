"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { blockedMessage, contactViolations } from "@/modules/messages/safety";
import { buttonClass, inputClass } from "@/components/form";
import { reportConversationAction, sendMessageAction, type MessageFormState } from "@/modules/messages/actions";
import { MESSAGE_ERRORS } from "@/modules/messages/schema";

const errorText = (code: string, fr: boolean) => (MESSAGE_ERRORS[code] ?? MESSAGE_ERRORS.failed)[fr ? "fr" : "en"];

export function MessageForm({ conversation, fr }: { conversation: string; fr: boolean }) {
  const [state, action, pending] = useActionState<MessageFormState, FormData>(sendMessageAction, {});
  const form = useRef<HTMLFormElement>(null);
  // The warning belongs to the text typed since the last send; a send clears both.
  const [typed, setTyped] = useState<{ after: number; kinds: string[] }>({ after: 0, kinds: [] });
  const live = typed.after === (state.sent ?? 0) ? typed.kinds : [];
  useEffect(() => { if (state.sent) form.current?.reset(); }, [state.sent]);
  return (
    <form ref={form} action={action} className="flex flex-col gap-2">
      <input type="hidden" name="conversation" value={conversation} />
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
        {fr ? "Votre message" : "Your message"}
        <textarea name="body" rows={3} maxLength={2000} required className={inputClass} aria-describedby="msg-rule"
          onChange={(e) => setTyped({ after: state.sent ?? 0, kinds: contactViolations(e.currentTarget.value, true) })}
          placeholder={fr ? "Heure de ramassage, directions, questions…" : "Pick-up time, directions, questions…"} />
      </label>
      <p id="msg-rule" className="text-xs text-zinc-500">{fr ? "Pas de numéros, courriels, liens ni paiements hors de l'application : ils ne seront pas envoyés." : "No phone numbers, emails, links or payment outside the app: they won't be sent."}</p>
      {live.length ? <p role="status" className="text-sm text-warn">{blockedMessage(live, fr).replace(/^Not sent: it includes/, "This includes").replace(/^Pas envoyé : le texte contient/, "Ce texte contient")}</p> : null}
      {state.error === "blocked" ? <p role="alert" className="text-sm text-red-700">{blockedMessage(state.blocked ?? [], fr)}</p>
        : state.error ? <p role="alert" className="text-sm text-red-700">{errorText(state.error, fr)}</p> : null}
      <button type="submit" disabled={pending || live.length > 0} className={`${buttonClass} w-fit disabled:opacity-60`}>{pending ? "…" : fr ? "Envoyer" : "Send"}</button>
    </form>
  );
}

export function ReportConversationForm({ conversation, fr }: { conversation: string; fr: boolean }) {
  const [state, action, pending] = useActionState<MessageFormState, FormData>(reportConversationAction, {});
  if (state.reported) return <p role="status" className="text-sm text-emerald-800">{fr ? "Merci. Notre équipe va lire la conversation." : "Thanks. Our team will read the conversation."}</p>;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-zinc-600 underline">{fr ? "Signaler cette conversation" : "Report this conversation"}</summary>
      <form action={action} className="mt-2 flex flex-col gap-2">
        <input type="hidden" name="conversation" value={conversation} />
        <label className="flex flex-col gap-1">{fr ? "Que s'est-il passé?" : "What happened?"}
          <input name="reason" maxLength={500} required className={inputClass}
            placeholder={fr ? "Ex. : on m'a demandé de payer en dehors de la plateforme" : "E.g. asked me to pay outside the platform"} />
        </label>
        {state.error ? <p role="alert" className="text-red-700">{errorText(state.error, fr)}</p> : null}
        <button type="submit" disabled={pending} className="w-fit rounded-lg border border-zinc-300 px-3 py-1.5 font-medium text-zinc-800 hover:bg-zinc-50">
          {fr ? "Envoyer à notre équipe" : "Send to our team"}
        </button>
      </form>
    </details>
  );
}
