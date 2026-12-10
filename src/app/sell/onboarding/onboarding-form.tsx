"use client";

import { useActionState, useState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { FormSteps } from "@/components/form-steps";
import { translator } from "@/lib/i18n";
import { toHandle } from "@/modules/sharing/links";
import { onboardVendor, type OnboardingState } from "./actions";

export function OnboardingForm({ siteUrl, fr }: { siteUrl: string; fr: boolean }) {
  const t = translator(fr);
  const [state, action, pending] = useActionState<OnboardingState, FormData>(onboardVendor, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [kind, setKind] = useState(v.kind ?? "individual");
  const [name, setName] = useState(v.displayName ?? "");
  const [handle, setHandle] = useState(v.handle ?? "");
  const [delivers, setDelivers] = useState(v.offersDelivery === "on");
  const shownHandle = handle || toHandle(name) || (fr ? "votre-boutique" : "your-store");

  return (
    <form action={action} className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5 sm:p-8">
      <FormMessage error={state.error} />
      <FormSteps fr={fr} errorFields={Object.keys(e)}
        steps={[
          { title: t("Who is selling?", "Qui vend?"), hint: t("This decides which checks we do and what badge customers see.", "Cela détermine nos vérifications et le badge que voient les clients.") },
          { title: t("Your store", "Votre boutique"), hint: t("The name and link customers will see and share.", "Le nom et le lien que les clients verront et partageront.") },
          { title: t("Pick-up location", "Lieu de cueillette"), hint: t("Customers see only your city until they book. The street address is shared after a confirmed order.", "Les clients voient seulement votre ville avant de réserver. L'adresse est communiquée après une commande confirmée.") },
        ]}
        submit={<button type="submit" className={buttonClass} disabled={pending}>{pending ? t("Creating your store…", "Création de votre boutique…") : t("Create my store", "Créer ma boutique")}</button>}>

      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">{t("Who is selling?", "Qui vend?")}</legend>
        {[
          ["individual", t("Just me", "Moi seulement"), t("You rent out or sell your own things. You won't be shown as a registered business.", "Vous louez ou vendez vos propres affaires. Vous ne serez pas présenté comme une entreprise enregistrée.")],
          ["sole_proprietor", t("Sole proprietor", "Entreprise individuelle"), t("You run an unincorporated business.", "Vous exploitez une entreprise non constituée en société.")],
          ["incorporated", t("Incorporated business", "Société constituée"), t("Your business is incorporated.", "Votre entreprise est constituée en société.")],
        ].map(([value, label, help]) => (
          <label key={value} className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-line p-4 transition-colors hover:border-line-strong has-[:checked]:border-rent has-[:checked]:bg-rent-soft">
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="mt-1" />
            <span><span className="font-semibold text-ink">{label}</span><br /><span className="text-sm text-zinc-600">{help}</span></span>
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="sr-only">{t("Your store", "Votre boutique")}</legend>
        <Field label={t("Store name", "Nom de la boutique")} name="displayName" value={name} onChange={(ev) => setName(ev.target.value)} required error={e.displayName} />
        {kind !== "individual" ? (
          <Field label={t("Registered business name", "Raison sociale")} name="legalName" defaultValue={v.legalName} required error={e.legalName} hint={t("Used for verification and invoices. We check it before showing a business badge.", "Sert à la vérification et aux factures. Nous la vérifions avant d'afficher un badge d'entreprise.")} />
        ) : null}
        <Field
          label={t("Store link", "Lien de la boutique")}
          name="handle"
          value={handle}
          onChange={(ev) => setHandle(ev.target.value)}
          placeholder={toHandle(name) ?? (fr ? "votre-boutique" : "your-store")}
          error={e.handle}
          hint={<>{t("Your followers will use ", "Vos abonnés utiliseront ")}<strong>{siteUrl.replace(/^https?:\/\//, "")}/v/{toHandle(shownHandle) ?? shownHandle}</strong></>}
        />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-ink">{t("What will you offer?", "Qu'offrirez-vous?")}</span>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="rents" defaultChecked={v.rents !== undefined ? v.rents === "on" : true} /> {t("I rent things out", "Je loue des articles")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sells" defaultChecked={v.sells === "on"} /> {t("I sell things", "Je vends des articles")}</label>
          {e.rents ? <p className="text-xs text-red-700">{e.rents[0]}</p> : null}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="sr-only">{t("Pickup location", "Lieu de cueillette")}</legend>
        <Field label={t("Street address", "Adresse municipale")} name="line1" defaultValue={v.line1} autoComplete="address-line1" required error={e.line1} />
        <Field label={t("Unit (optional)", "Unité (facultatif)")} name="line2" defaultValue={v.line2} autoComplete="address-line2" error={e.line2} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("City or town", "Ville ou village")} name="city" defaultValue={v.city} autoComplete="address-level2" required error={e.city} />
          <div className="flex flex-col gap-1">
            <label htmlFor="province" className="text-sm font-medium text-zinc-900">{t("Province", "Province")}</label>
            <select id="province" name="province" className={inputClass} defaultValue="NB"><option value="NB">{t("New Brunswick", "Nouveau-Brunswick")}</option></select>
          </div>
          <Field label={t("Postal code", "Code postal")} name="postalCode" defaultValue={v.postalCode} autoComplete="postal-code" required error={e.postalCode} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="offersDelivery" checked={delivers} onChange={(ev) => setDelivers(ev.target.checked)} /> {t("I can deliver locally", "Je peux livrer localement")}
        </label>
        {delivers ? <Field label={t("Delivery distance (km)", "Distance de livraison (km)")} name="deliveryRadiusKm" type="number" min={1} max={300} defaultValue={v.deliveryRadiusKm} error={e.deliveryRadiusKm} /> : null}
      </fieldset>
      </FormSteps>
    </form>
  );
}
