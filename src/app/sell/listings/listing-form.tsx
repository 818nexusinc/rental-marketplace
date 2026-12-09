"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ListingDraft } from "@/modules/listings/assistant-schema";
import { ListingAssistant } from "./listing-assistant";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { CONDITIONS } from "@/modules/listings/schema";
import type { CategoryOption } from "@/modules/listings/service";
import { saveListingAction, type ListingFormState } from "./actions";
import { PhotoPicker, type Photo } from "./photo-picker";

export interface ListingFormDefaults {
  productId?: string;
  category?: string;
  title?: string;
  description?: string;
  condition?: string;
  brand?: string;
  model?: string;
  rents: boolean;
  dailyRate?: string;
  weeklyRate?: string;
  deposit?: string;
  minDays?: string;
  bookingMode?: string;
  sells: boolean;
  gives?: boolean;
  salePrice?: string;
  quantity?: string;
  isLive: boolean;
}

const CONDITION_FR: Record<string, string> = { new: "Neuf", like_new: "Comme neuf", good: "Bon", fair: "Passable", refurbished: "Remis à neuf" };

const secondaryButton =
  "rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 disabled:opacity-60";

export function ListingForm(props: {
  organizationId: string;
  categories: CategoryOption[];
  defaults: ListingFormDefaults;
  photos: Photo[];
  /** Show "Draft it for me" (AI provider configured). */
  assistant?: boolean;
  fr?: boolean;
}) {
  const fr = Boolean(props.fr);
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [state, action, pending] = useActionState<ListingFormState, FormData>(saveListingAction, {});
  const d = props.defaults;
  const v: Record<string, string | undefined> = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const pick = (key: keyof ListingFormDefaults) => (state.values ? v[key] : (d[key] as string | undefined)) ?? "";

  const [category, setCategory] = useState(pick("category"));
  const [rents, setRents] = useState(state.values ? v.rents === "on" : d.rents);
  const [sells, setSells] = useState(state.values ? v.sells === "on" : d.sells);
  const [gives, setGives] = useState(state.values ? v.gives === "on" : Boolean(d.gives));
  const giveAway = (on: boolean) => {
    setGives(on);
    if (on) { setRents(false); setSells(false); }
  };
  const chosen = props.categories.find((c) => c.slug === category);

  // AI draft: switch on the offer types it suggests, then fill the fields once they exist.
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const applyDraft = (dr: ListingDraft) => {
    if (props.categories.some((c) => c.slug === dr.category)) setCategory(dr.category);
    if (!gives && dr.suggested_daily_rate_dollars != null) setRents(true);
    if (!gives && dr.suggested_sale_price_dollars != null) setSells(true);
    setDraft(dr);
  };
  useEffect(() => {
    const form = formRef.current;
    if (!draft || !form) return;
    const set = (name: string, value: string | number | null) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (el && value != null && value !== "") el.value = String(value);
    };
    set("title", draft.title);
    set("description", draft.description);
    set("condition", draft.condition);
    set("brand", draft.brand);
    set("model", draft.model);
    set("dailyRate", draft.suggested_daily_rate_dollars);
    set("deposit", draft.suggested_deposit_dollars);
    set("salePrice", draft.suggested_sale_price_dollars);
    setDraft(null);
  }, [draft]);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-8">
      <FormMessage error={state.error} />
      <input type="hidden" name="organizationId" value={props.organizationId} />
      {d.productId ? <input type="hidden" name="productId" value={d.productId} /> : null}

      <PhotoPicker organizationId={props.organizationId} initial={props.photos} error={e.photoPaths} fr={fr} />
      {props.assistant ? <ListingAssistant organizationId={props.organizationId} onDraft={applyDraft} fr={fr} /> : null}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 font-semibold text-zinc-900">{t("About the item", "À propos de l'article")}</legend>
        <div className="flex flex-col gap-1">
          <label htmlFor="category" className="text-sm font-medium text-zinc-900">{t("Category", "Catégorie")}</label>
          <select id="category" name="category" value={category} onChange={(ev) => setCategory(ev.target.value)} required className={inputClass}
            aria-invalid={e.category ? true : undefined} aria-describedby="category-hint">
            <option value="" disabled>{t("Choose a category", "Choisissez une catégorie")}</option>
            {props.categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
          </select>
          <p id="category-hint" className="text-xs text-zinc-500">
            {fr
              ? (chosen?.examples_fr ? `Par exemple : ${chosen.examples_fr}` : "Choisissez la catégorie la plus proche.")
              : (chosen?.examples_en ? `For example: ${chosen.examples_en}` : "Pick the closest match.")}
          </p>
          {chosen?.listing_review_required ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {t("Items in this category are checked by our team before they go live, usually within a day.",
                "Les articles de cette catégorie sont vérifiés par notre équipe avant leur mise en ligne, habituellement en moins d'une journée.")}
            </p>
          ) : null}
          {e.category ? <p className="text-xs text-red-700">{e.category[0]}</p> : null}
        </div>
        <Field label={t("Title", "Titre")} name="title" defaultValue={pick("title")} required maxLength={120} error={e.title}
          hint={t("What would someone search for? For example: DeWalt 20V cordless drill", "Que chercherait quelqu'un? Par exemple : perceuse sans fil DeWalt 20 V")} />
        <div className="flex flex-col gap-1">
          <label htmlFor="description" className="text-sm font-medium text-zinc-900">{t("Description", "Description")}</label>
          <textarea id="description" name="description" defaultValue={pick("description")} rows={5} maxLength={4000} className={inputClass}
            placeholder={t("What's included, size, how to use it, anything a renter or buyer should know.", "Ce qui est inclus, la taille, le mode d'emploi, tout ce qu'un locataire ou un acheteur devrait savoir.")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="condition" className="text-sm font-medium text-zinc-900">{t("Condition", "État")}</label>
            <select id="condition" name="condition" defaultValue={pick("condition") || "good"} className={inputClass}>
              {CONDITIONS.map(([value, label]) => <option key={value} value={value}>{fr ? CONDITION_FR[value] : label}</option>)}
            </select>
          </div>
          <Field label={t("Brand (optional)", "Marque (facultatif)")} name="brand" defaultValue={pick("brand")} maxLength={60} />
          <Field label={t("Model (optional)", "Modèle (facultatif)")} name="model" defaultValue={pick("model")} maxLength={60} />
        </div>
        <Field label={t("How many do you have?", "Combien en avez-vous?")} name="quantity" type="number" min={1} max={999} defaultValue={pick("quantity") || "1"} required
          error={e.quantity} className={`${inputClass} max-w-32`} hint={t("Identical units you can rent or sell at the same time.", "Unités identiques que vous pouvez louer ou vendre en même temps.")} />
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 font-semibold text-zinc-900">{t("Rent, sell or give away", "Louer, vendre ou donner")}</legend>
        {e.rents ? <p className="text-xs text-red-700">{e.rents[0]}</p> : null}

        <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4">
          <label className="flex items-center gap-2 font-medium text-zinc-900">
            <input type="checkbox" name="rents" checked={rents} onChange={(ev) => { setRents(ev.target.checked); if (ev.target.checked) setGives(false); }} /> {t("Rent it out", "Le louer")}
          </label>
          {rents ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Price per day ($)", "Prix par jour ($)")} name="dailyRate" inputMode="decimal" defaultValue={pick("dailyRate")} required error={e.dailyRate} />
              <Field label={t("Price per week ($, optional)", "Prix par semaine ($, facultatif)")} name="weeklyRate" inputMode="decimal" defaultValue={pick("weeklyRate")} error={e.weeklyRate}
                hint={t("A discount for 7 days or more.", "Un rabais pour 7 jours ou plus.")} />
              <Field label={t("Refundable deposit ($, optional)", "Dépôt remboursable ($, facultatif)")} name="deposit" inputMode="decimal" defaultValue={pick("deposit")} error={e.deposit}
                hint={chosen?.deposit_required ? t("Recommended for this category.", "Recommandé pour cette catégorie.") : t("Held and returned after a good return.", "Retenu, puis libéré après un retour en bon état.")} />
              <Field label={t("Minimum days", "Nombre minimum de jours")} name="minDays" type="number" min={1} max={90} defaultValue={pick("minDays") || "1"} error={e.minDays} />
              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-sm font-medium text-zinc-900">{t("Bookings", "Réservations")}</span>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="bookingMode" value="instant" defaultChecked={(pick("bookingMode") || "instant") === "instant"} /> {t("Instant: confirmed when paid", "Instantanée : confirmée au paiement")}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="bookingMode" value="request" defaultChecked={pick("bookingMode") === "request"} /> {t("On request: I approve each booking", "Sur demande : j'approuve chaque réservation")}
                </label>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4">
          <label className="flex items-center gap-2 font-medium text-zinc-900">
            <input type="checkbox" name="sells" checked={sells} onChange={(ev) => { setSells(ev.target.checked); if (ev.target.checked) setGives(false); }} /> {t("Sell it", "Le vendre")}
          </label>
          {sells ? (
            <Field label={t("Price ($)", "Prix ($)")} name="salePrice" inputMode="decimal" defaultValue={pick("salePrice")} required error={e.salePrice}
              className={`${inputClass} max-w-48`} hint={t("In Canadian dollars.", "En dollars canadiens.")} />
          ) : null}
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <label className="flex items-center gap-2 font-medium text-zinc-900">
            <input type="checkbox" name="gives" checked={gives} onChange={(ev) => giveAway(ev.target.checked)} /> {t("Give it away free", "Le donner gratuitement")}
          </label>
          <p className="text-sm text-zinc-600">
            {t("Declutter and help a neighbour. Free, pick-up only: someone claims it, you hand it over. No payment and no commission.",
              "Désencombrez et aidez un voisin. Gratuit, cueillette seulement : quelqu'un le réclame, vous le lui remettez. Aucun paiement, aucune commission.")}
          </p>
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value="publish" disabled={pending} className={buttonClass}>
          {pending ? t("Saving…", "Enregistrement…") : d.isLive ? t("Save changes", "Enregistrer les modifications") : t("Publish", "Publier")}
        </button>
        {!d.isLive ? (
          <button type="submit" name="intent" value="draft" disabled={pending} className={secondaryButton}>{t("Save as draft", "Enregistrer comme brouillon")}</button>
        ) : null}
      </div>
    </form>
  );
}
