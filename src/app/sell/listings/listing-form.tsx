"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ListingDraft } from "@/modules/listings/assistant-schema";
import { ListingAssistant } from "./listing-assistant";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { CONDITIONS } from "@/modules/listings/schema";
import type { CategoryOption } from "@/modules/listings/service";
import { saveListingAction, type ListingFormState } from "./actions";
import { PhotoPicker, type Photo } from "./photo-picker";
import { FormSteps } from "@/components/form-steps";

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
  "press inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-white px-5 text-[15px] font-semibold text-ink hover:border-ink disabled:opacity-60";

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

  const anyOffer = rents || sells || gives;
  const offerCheck = useRef<HTMLInputElement>(null);
  useEffect(() => {
    offerCheck.current?.setCustomValidity(anyOffer ? "" : t("Choose at least one: rent, sell or give away.", "Choisissez au moins une option : louer, vendre ou donner."));
  });
  const accent = gives && !rents && !sells ? "give" : sells && !rents ? "buy" : "rent";
  const choice = (on: boolean, tone: string) =>
    `relative flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-4 transition-colors ${on ? tone : "border-line bg-white hover:border-line-strong"}`;

  const steps = [
    { title: t("Photos", "Photos"), hint: t("Clear photos in good light sell and rent faster. The first one is the cover.", "Des photos claires et bien éclairées se louent et se vendent plus vite. La première sert de couverture.") },
    { title: t("Details", "Détails"), hint: t("What it is and what condition it's in.", "Ce que c'est et dans quel état.") },
    { title: t("Rent, sell or give", "Louer, vendre ou donner"), hint: t("Pick one or both of rent and sell, or give it away free.", "Choisissez louer, vendre ou les deux, ou donnez-le gratuitement.") },
    { title: t("Price and stock", "Prix et quantité"), hint: gives && !rents && !sells ? t("Giveaways are free and pick-up only.", "Les dons sont gratuits et en cueillette seulement.") : t("You can change these any time.", "Vous pourrez les modifier en tout temps.") },
  ];

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-6">
      <FormMessage error={state.error} />
      <input type="hidden" name="organizationId" value={props.organizationId} />
      {d.productId ? <input type="hidden" name="productId" value={d.productId} /> : null}

      <FormSteps steps={steps} fr={fr} accent={accent} errorFields={Object.keys(e)}
        saveKey={`listing:${d.productId ?? `new:${props.organizationId}`}`}
        submit={<>
          {!d.isLive ? (
            <button type="submit" name="intent" value="draft" disabled={pending} className={secondaryButton}>{t("Save as draft", "Enregistrer comme brouillon")}</button>
          ) : null}
          <button type="submit" name="intent" value="publish" disabled={pending} className={buttonClass}>
            {pending ? t("Saving…", "Enregistrement…") : d.isLive ? t("Save changes", "Enregistrer les modifications") : t("Publish", "Publier")}
          </button>
        </>}>
        <>
          <PhotoPicker organizationId={props.organizationId} initial={props.photos} error={e.photoPaths} fr={fr} />
          {props.assistant ? <ListingAssistant organizationId={props.organizationId} onDraft={applyDraft} fr={fr} /> : null}
        </>

        <>
          <div className="flex flex-col gap-1">
            <label htmlFor="category" className="text-sm font-semibold text-ink">{t("Category", "Catégorie")}</label>
            <select id="category" name="category" value={category} onChange={(ev) => setCategory(ev.target.value)} required className={inputClass}
              aria-invalid={e.category ? true : undefined} aria-describedby="category-hint">
              <option value="" disabled>{t("Choose a category", "Choisissez une catégorie")}</option>
              {props.categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
            </select>
            <p id="category-hint" className="text-sm text-zinc-600">
              {fr
                ? (chosen?.examples_fr ? `Par exemple : ${chosen.examples_fr}` : "Choisissez la catégorie la plus proche.")
                : (chosen?.examples_en ? `For example: ${chosen.examples_en}` : "Pick the closest match.")}
            </p>
            {chosen?.listing_review_required ? (
              <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink">
                {t("Items in this category are checked by our team before they go live, usually within a day.",
                  "Les articles de cette catégorie sont vérifiés par notre équipe avant leur mise en ligne, habituellement en moins d'une journée.")}
              </p>
            ) : null}
            {e.category ? <p className="text-sm font-semibold text-red-700">{e.category[0]}</p> : null}
          </div>
          <Field label={t("Title", "Titre")} name="title" defaultValue={pick("title")} required maxLength={120} error={e.title}
            hint={t("What would someone search for? For example: DeWalt 20V cordless drill", "Que chercherait quelqu'un? Par exemple : perceuse sans fil DeWalt 20 V")} />
          <div className="flex flex-col gap-1">
            <label htmlFor="description" className="text-sm font-semibold text-ink">{t("Description", "Description")}</label>
            <textarea id="description" name="description" defaultValue={pick("description")} rows={5} maxLength={4000} className={inputClass}
              placeholder={t("What's included, size, how to use it, anything a renter or buyer should know.", "Ce qui est inclus, la taille, le mode d'emploi, tout ce qu'un locataire ou un acheteur devrait savoir.")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="condition" className="text-sm font-semibold text-ink">{t("Condition", "État")}</label>
              <select id="condition" name="condition" defaultValue={pick("condition") || "good"} className={inputClass}>
                {CONDITIONS.map(([value, label]) => <option key={value} value={value}>{fr ? CONDITION_FR[value] : label}</option>)}
              </select>
            </div>
            <Field label={t("Brand (optional)", "Marque (facultatif)")} name="brand" defaultValue={pick("brand")} maxLength={60} />
            <Field label={t("Model (optional)", "Modèle (facultatif)")} name="model" defaultValue={pick("model")} maxLength={60} />
          </div>
        </>

        <>
          <input ref={offerCheck} tabIndex={-1} aria-hidden="true" className="sr-only" value="" onChange={() => {}} />
          {e.rents ? <p className="text-sm font-semibold text-red-700">{e.rents[0]}</p> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={choice(rents, "border-rent bg-rent-soft")}>
              <span className="flex items-center gap-2 font-semibold text-ink">
                <input type="checkbox" name="rents" checked={rents} className="accent-[var(--color-rent)]" onChange={(ev) => { setRents(ev.target.checked); if (ev.target.checked) setGives(false); }} />
                <span className="mark mark-rent" aria-hidden="true" />{t("Rent it out", "Le louer")}
              </span>
              <span className="text-sm text-zinc-600">{t("Earn from it again and again. Paid per day, with an optional deposit.", "Rentabilisez-le encore et encore. Payé à la journée, avec un dépôt facultatif.")}</span>
            </label>
            <label className={choice(sells, "border-buy bg-buy-soft")}>
              <span className="flex items-center gap-2 font-semibold text-ink">
                <input type="checkbox" name="sells" checked={sells} className="accent-[var(--color-buy)]" onChange={(ev) => { setSells(ev.target.checked); if (ev.target.checked) setGives(false); }} />
                <span className="mark mark-buy" aria-hidden="true" />{t("Sell it", "Le vendre")}
              </span>
              <span className="text-sm text-zinc-600">{t("One price. The buyer pays online and picks it up or you deliver.", "Un seul prix. L'acheteur paie en ligne et vient le chercher, ou vous livrez.")}</span>
            </label>
            <label className={choice(gives, "border-give bg-give-soft")}>
              <span className="flex items-center gap-2 font-semibold text-ink">
                <input type="checkbox" name="gives" checked={gives} className="accent-[var(--color-give)]" onChange={(ev) => giveAway(ev.target.checked)} />
                <span className="mark mark-give" aria-hidden="true" />{t("Give it away", "Le donner")}
              </span>
              <span className="text-sm text-zinc-600">{t("Free, pick-up only. Someone claims it, you hand it over. No payment, no commission.", "Gratuit, cueillette seulement. Quelqu'un le réclame, vous le remettez. Aucun paiement, aucune commission.")}</span>
            </label>
          </div>
        </>

        <>
          {rents ? (
            <fieldset className="flex flex-col gap-4 rounded-xl border border-rent/30 bg-rent-soft/40 p-4">
              <legend className="flex items-center gap-2 px-1 font-semibold text-ink"><span className="mark mark-rent" aria-hidden="true" />{t("Renting", "Location")}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Price per day ($)", "Prix par jour ($)")} name="dailyRate" inputMode="decimal" defaultValue={pick("dailyRate")} required error={e.dailyRate} />
                <Field label={t("Price per week ($, optional)", "Prix par semaine ($, facultatif)")} name="weeklyRate" inputMode="decimal" defaultValue={pick("weeklyRate")} error={e.weeklyRate}
                  hint={t("A discount for 7 days or more.", "Un rabais pour 7 jours ou plus.")} />
                <Field label={t("Refundable deposit ($, optional)", "Dépôt remboursable ($, facultatif)")} name="deposit" inputMode="decimal" defaultValue={pick("deposit")} error={e.deposit}
                  hint={chosen?.deposit_required ? t("Recommended for this category.", "Recommandé pour cette catégorie.") : t("Held and returned after a good return.", "Retenu, puis libéré après un retour en bon état.")} />
                <Field label={t("Minimum days", "Nombre minimum de jours")} name="minDays" type="number" min={1} max={90} defaultValue={pick("minDays") || "1"} error={e.minDays} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-ink">{t("Bookings", "Réservations")}</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-white p-3 text-sm has-[:checked]:border-rent">
                    <input type="radio" name="bookingMode" value="instant" className="mt-0.5" defaultChecked={(pick("bookingMode") || "instant") === "instant"} />
                    <span><strong className="font-semibold">{t("Instant", "Instantanée")}</strong><br />{t("Confirmed as soon as it's paid.", "Confirmée dès le paiement.")}</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-white p-3 text-sm has-[:checked]:border-rent">
                    <input type="radio" name="bookingMode" value="request" className="mt-0.5" defaultChecked={pick("bookingMode") === "request"} />
                    <span><strong className="font-semibold">{t("On request", "Sur demande")}</strong><br />{t("You approve each booking within 24 hours.", "Vous approuvez chaque réservation en moins de 24 heures.")}</span>
                  </label>
                </div>
              </div>
            </fieldset>
          ) : null}
          {sells ? (
            <fieldset className="flex flex-col gap-4 rounded-xl border border-buy/30 bg-buy-soft/40 p-4">
              <legend className="flex items-center gap-2 px-1 font-semibold text-ink"><span className="mark mark-buy" aria-hidden="true" />{t("Selling", "Vente")}</legend>
              <Field label={t("Price ($)", "Prix ($)")} name="salePrice" inputMode="decimal" defaultValue={pick("salePrice")} required error={e.salePrice}
                className={`${inputClass} max-w-48`} hint={t("In Canadian dollars.", "En dollars canadiens.")} />
            </fieldset>
          ) : null}
          {gives ? (
            <p className="flex items-start gap-2 rounded-xl border border-give/30 bg-give-soft px-4 py-3 text-sm text-ink">
              <span className="mark mark-give mt-1.5" aria-hidden="true" />
              {t("Free and pick-up only. People can hold up to 3 claims; a claim lapses after 14 days if not picked up.", "Gratuit et en cueillette seulement. Une personne peut avoir jusqu'à 3 réservations; une réservation expire après 14 jours sans cueillette.")}
            </p>
          ) : null}
          <Field label={t("How many do you have?", "Combien en avez-vous?")} name="quantity" type="number" min={1} max={999} defaultValue={pick("quantity") || "1"} required
            error={e.quantity} className={`${inputClass} max-w-32`} hint={t("Identical units you can rent or sell at the same time.", "Unités identiques que vous pouvez louer ou vendre en même temps.")} />
        </>
      </FormSteps>
    </form>
  );
}
