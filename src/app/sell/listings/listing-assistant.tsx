"use client";

import { useState, useTransition } from "react";
import type { ListingDraft } from "@/modules/listings/assistant-schema";
import { draftListingAction } from "./actions";

/**
 * "Draft it for me": sends the uploaded photos and a few words to the AI and fills the form.
 * The vendor reviews everything before saving; prices are suggestions only.
 */
export function ListingAssistant(props: { organizationId: string; onDraft: (d: ListingDraft) => void; fr?: boolean }) {
  const t = (en: string, frText: string) => (props.fr ? frText : en);
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  const [pending, start] = useTransition();

  return (
    <section aria-labelledby="assistant" className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
      <h2 id="assistant" className="font-semibold text-zinc-900">{t("Draft it for me", "Rédigez-la pour moi")}</h2>
      <p className="text-sm text-zinc-700">
        {t("Add photos above, write a few words (brand, what's included, anything wrong with it), and we'll fill in the form. Check everything before you publish: prices are only suggestions.",
          "Ajoutez des photos ci-dessus, écrivez quelques mots (marque, ce qui est inclus, défauts éventuels) et nous remplirons le formulaire. Vérifiez tout avant de publier : les prix ne sont que des suggestions.")}
      </p>
      <label htmlFor="ai-notes" className="sr-only">{t("Notes for the assistant", "Notes pour l'assistant")}</label>
      <textarea id="ai-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000}
        placeholder={t("e.g. Bosch hammer drill, 2 batteries and charger, a few scratches", "p. ex. perceuse à percussion Bosch, 2 batteries et chargeur, quelques égratignures")}
        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
          onClick={(e) => {
            const form = e.currentTarget.form;
            const photoPaths = form ? new FormData(form).getAll("photoPaths").map(String) : [];
            setMessage(null);
            start(async () => {
              const r = await draftListingAction(props.organizationId, photoPaths, notes);
              if (!r.ok) { setMessage({ error: true, text: r.error }); return; }
              props.onDraft(r.draft);
              setChecks(r.draft.check_before_publishing);
              setMessage({ error: false, text: t("Filled in below. Read it over and change anything that isn't right.", "C'est rempli ci-dessous. Relisez et corrigez ce qui ne convient pas.") });
            });
          }}>
          {pending ? t("Drafting… (about 10 seconds)", "Rédaction… (environ 10 secondes)") : t("Draft my listing", "Rédiger mon annonce")}
        </button>
        {message ? <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-red-800" : "text-emerald-900"}`}>{message.text}</p> : null}
      </div>
      {checks.length ? (
        <div className="text-sm text-zinc-700">
          <p className="font-medium">{t("Worth checking:", "À vérifier :")}</p>
          <ul className="list-disc pl-5">{checks.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      ) : null}
    </section>
  );
}
