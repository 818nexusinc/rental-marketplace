"use client";

import { useActionState } from "react";
import { buttonClass, Field, FormMessage } from "@/components/form";
import { startGiving, type GiveState } from "./actions";

export interface GiveDefaults { displayName: string; line1: string; line2: string; city: string; postalCode: string }

export function GiveForm({ defaults, fr = false }: { defaults: GiveDefaults; fr?: boolean }) {
  const [state, action, pending] = useActionState<GiveState, FormData>(startGiving, {});
  const t = (en: string, frText: string) => (fr ? frText : en);
  const v = state.values ?? (defaults as unknown as Record<string, string>);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage error={state.error} />
      <Field label={t("Name people see", "Nom affiché")} name="displayName" defaultValue={v.displayName} required error={e.displayName}
        hint={t("Your first name is enough. It shows on your giveaways and your giving page.", "Votre prénom suffit. Il paraît sur vos dons et votre page de dons.")} />
      <p className="-mb-2 text-sm font-medium text-zinc-900">{t("Where people pick things up", "Où l'on vient chercher les articles")}</p>
      <p className="-mt-1 text-sm text-zinc-600">{t("People see only your town until you confirm a claim. The street address is shared with the person picking up.", "Les gens voient seulement votre localité jusqu'à ce qu'une réservation soit confirmée. L'adresse est communiquée à la personne qui vient chercher l'article.")}</p>
      <Field label={t("Street address", "Adresse municipale")} name="line1" defaultValue={v.line1} autoComplete="address-line1" required error={e.line1} />
      <Field label={t("Unit (optional)", "Unité (facultatif)")} name="line2" defaultValue={v.line2} autoComplete="address-line2" error={e.line2} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("City or town", "Ville ou village")} name="city" defaultValue={v.city} autoComplete="address-level2" required error={e.city} />
        <Field label={t("Postal code", "Code postal")} name="postalCode" defaultValue={v.postalCode} autoComplete="postal-code" required error={e.postalCode} />
      </div>
      <p className="text-xs text-zinc-500">{t("New Brunswick only during the pilot.", "Nouveau-Brunswick seulement pendant le projet pilote.")}</p>
      <div><button type="submit" disabled={pending} className={buttonClass}>{pending ? t("Setting up…", "Préparation…") : t("Next: add your item", "Suivant : ajouter votre article")}</button></div>
    </form>
  );
}
