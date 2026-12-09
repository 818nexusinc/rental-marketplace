"use client";

import { useActionState } from "react";
import { buttonClass, Field, FormMessage } from "@/components/form";
import { confirmPhoneCode, sendPhoneCode, type PhoneState } from "./actions";

export function PhoneForm({ testMode, fr }: { testMode: boolean; fr: boolean }) {
  const [sent, send, sending] = useActionState<PhoneState, FormData>(sendPhoneCode, { step: "number" });
  const [checked, confirm, confirming] = useActionState<PhoneState, FormData>(confirmPhoneCode, { step: "code" });
  const onCodeStep = sent.step === "code";
  // After a failed code check, a "number" step means start over.
  const restart = checked.step === "number" && Boolean(checked.error);

  return (
    <div className="flex flex-col gap-6">
      {testMode ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{fr ? "Mode test : aucun texto n'est envoyé. Utilisez un numéro de test configuré dans Supabase." : "Test mode: no texts are sent. Use a test number set up in Supabase."}</p>
      ) : null}

      <form action={send} className="flex flex-col gap-4">
        <FormMessage error={!onCodeStep ? sent.error : undefined} />
        <Field label={fr ? "Numéro de cellulaire" : "Mobile number"} name="phone" type="tel" autoComplete="tel-national" inputMode="tel" required
          defaultValue={sent.phone ?? ""} placeholder="506 555 0123" hint={fr ? "Numéros canadiens seulement. Les frais de messagerie texte habituels peuvent s'appliquer." : "Canadian numbers only. Standard text message rates may apply."} />
        <button type="submit" disabled={sending} className={buttonClass}>
          {sending ? (fr ? "Envoi…" : "Sending…") : onCodeStep ? (fr ? "Envoyer un nouveau code" : "Send a new code") : fr ? "M'envoyer un code par texto" : "Text me a code"}
        </button>
      </form>

      {onCodeStep && !restart ? (
        <form action={confirm} className="flex flex-col gap-4 border-t border-zinc-200 pt-6">
          <FormMessage error={checked.error} message={!checked.error ? sent.message : undefined} />
          <input type="hidden" name="phone" value={sent.phone} />
          <Field label={fr ? "Code à 6 chiffres" : "6-digit code"} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
          <button type="submit" disabled={confirming} className={buttonClass}>{confirming ? (fr ? "Vérification…" : "Checking…") : fr ? "Confirmer" : "Confirm"}</button>
        </form>
      ) : null}
      {restart ? <FormMessage error={checked.error} /> : null}
    </div>
  );
}
