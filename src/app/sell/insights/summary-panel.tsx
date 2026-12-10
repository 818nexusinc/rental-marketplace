"use client";

import { useActionState } from "react";
import { summariseAction, type SummaryState } from "./actions";

export function SummaryPanel({ organizationId, fr }: { organizationId: string; fr: boolean }) {
  const [state, action, pending] = useActionState<SummaryState, FormData>(summariseAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="organizationId" value={organizationId} />
      <button type="submit" disabled={pending} className="self-start rounded-lg border border-line-strong px-4 py-2 font-semibold hover:border-ink disabled:opacity-60">
        {pending ? (fr ? "Lecture de vos chiffres…" : "Reading your numbers…") : (fr ? "Expliquer mes chiffres" : "Explain my numbers")}
      </button>
      {state.error ? <p role="alert" className="text-sm text-danger">{fr ? "L'assistant n'a pas pu répondre. Réessayez plus tard." : "The assistant couldn't answer. Please try later."}</p> : null}
      {state.summary ? (
        <div className="flex flex-col gap-2 rounded-xl bg-fog p-4 text-sm" aria-live="polite">
          <p className="whitespace-pre-line">{state.summary}</p>
          {state.steps?.length ? <ul className="list-disc pl-5">{state.steps.map((s) => <li key={s}>{s}</li>)}</ul> : null}
          <p className="text-xs text-zinc-500">{fr ? "Rédigé par l'IA à partir de vos chiffres. Vérifiez avant d'agir." : "Written by AI from your numbers. Check before acting on it."}</p>
        </div>
      ) : null}
    </form>
  );
}
