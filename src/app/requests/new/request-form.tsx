"use client";

import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { saveRequestAction, type RequestFormState } from "../actions";

export interface RequestFormValues {
  id?: string; title: string; details: string; category: string; wants: string[]; budget: string; from: string; to: string; city: string; postalCode: string;
}

const WANTS = [
  { v: "rent", en: "Rent it", fr: "Le louer", tone: "peer-checked:bg-rent peer-checked:text-white" },
  { v: "buy", en: "Buy it", fr: "L'acheter", tone: "peer-checked:bg-buy peer-checked:text-white" },
  { v: "free", en: "Get it free", fr: "L'avoir gratuitement", tone: "peer-checked:bg-give peer-checked:text-white" },
];

export function RequestForm({ initial, categories, fr, today }: { initial: RequestFormValues; categories: { slug: string; name: string }[]; fr: boolean; today: string }) {
  const [state, action, pending] = useActionState<RequestFormState, FormData>(saveRequestAction, {});
  const t = (en: string, f: string) => (fr ? f : en);
  const v = (k: keyof RequestFormValues) => { const x = state.values?.[k] ?? initial[k]; return Array.isArray(x) ? x.join(",") : (x ?? ""); };
  const wants = (state.values?.wants as string[] | undefined) ?? initial.wants;
  const err = (k: string) => state.fieldErrors?.[k] ? <span className="text-sm text-red-700">{state.fieldErrors[k]}</span> : null;
  const label = "flex flex-col gap-1 text-sm font-medium";
  return (
    <form action={action} className="flex flex-col gap-5 rounded-2xl border border-line bg-white p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <label className={label}>{t("What are you looking for?", "Que cherchez-vous?")}
        <input name="title" required maxLength={80} defaultValue={v("title")} placeholder={t("e.g. Pressure washer", "p. ex. Laveuse à pression")} className={inputClass} />
        {err("title")}
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t("How would you like to get it?", "Comment voulez-vous l'obtenir?")}</legend>
        <div className="flex flex-wrap gap-2">
          {WANTS.map((w) => (
            <label key={w.v} className="cursor-pointer">
              <input type="checkbox" name="wants" value={w.v} defaultChecked={wants.includes(w.v)} className="peer sr-only" />
              <span className={`press inline-block rounded-xl border border-line px-4 py-2 text-sm font-semibold peer-focus-visible:ring-2 ${w.tone}`}>{t(w.en, w.fr)}</span>
            </label>
          ))}
        </div>
        <span className="text-xs text-zinc-500">{t("Pick all that work for you.", "Choisissez tout ce qui vous convient.")}</span>
        {err("wants")}
      </fieldset>
      <label className={label}>{t("Details (optional)", "Détails (facultatif)")}
        <textarea name="details" rows={3} maxLength={1000} defaultValue={v("details")} placeholder={t("Size, brand, what it's for…", "Taille, marque, usage…")} className={inputClass} />
        {err("details")}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{t("Category (optional)", "Catégorie (facultatif)")}
          <select name="category" defaultValue={v("category")} className={inputClass}>
            <option value="">{t("Not sure", "Je ne sais pas")}</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </label>
        <label className={label}>{t("Budget (optional)", "Budget (facultatif)")}
          <input name="budget" inputMode="decimal" defaultValue={v("budget")} placeholder="$" className={inputClass} />
          <span className="text-xs font-normal text-zinc-500">{t("Total you'd pay, for renting or buying.", "Total que vous paieriez, en location ou à l'achat.")}</span>
          {err("budget")}
        </label>
        <label className={label}>{t("Needed from (optional)", "Requis à partir du (facultatif)")}
          <input type="date" name="from" min={today} defaultValue={v("from")} className={inputClass} />
        </label>
        <label className={label}>{t("Until (optional)", "Jusqu'au (facultatif)")}
          <input type="date" name="to" min={today} defaultValue={v("to")} className={inputClass} />
          {err("to")}
        </label>
        <label className={label}>{t("Town", "Ville")}
          <input name="city" required defaultValue={v("city")} autoComplete="address-level2" placeholder="Moncton" className={inputClass} />
          {err("city")}
        </label>
        <label className={label}>{t("Postal code", "Code postal")}
          <input name="postalCode" required maxLength={7} defaultValue={v("postalCode")} autoComplete="postal-code" placeholder="E1B 2C3" className={inputClass} />
          <span className="text-xs font-normal text-zinc-500">{t("Only the first 3 characters are shown.", "Seuls les 3 premiers caractères sont affichés.")}</span>
          {err("postalCode")}
        </label>
      </div>
      <p className="text-xs text-zinc-500">{t("Your first name and last initial are shown. Don't add phone numbers, emails or links: people answer with a listing here and you talk in the app.",
        "Votre prénom et l'initiale de votre nom sont affichés. N'ajoutez ni numéro, ni courriel, ni lien : les gens répondent avec une annonce ici et vous échangez dans l'application.")}</p>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p> : null}
      <button type="submit" disabled={pending} className={`${buttonClass} w-full sm:w-fit`}>
        {pending ? t("Saving…", "Enregistrement…") : initial.id ? t("Save changes", "Enregistrer") : t("Post my request", "Publier ma demande")}
      </button>
    </form>
  );
}
