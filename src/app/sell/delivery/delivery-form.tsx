"use client";

import { useActionState, useState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { saveDeliveryAction, type DeliveryFormState } from "./actions";

export interface DeliveryDefaults { offers: boolean; fee: string; perKm: string; radiusKm: string; cities: string }

export function DeliveryForm({ organizationId, defaults, mapped, fr = false }: { organizationId: string; defaults: DeliveryDefaults; mapped: boolean; fr?: boolean }) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [state, action, pending] = useActionState<DeliveryFormState, FormData>(saveDeliveryAction, {});
  const [offers, setOffers] = useState(defaults.offers);
  const e = state.errors ?? {};
  const err = (k: string) => (e[k] ? [e[k]] : undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage error={state.error} message={state.done ? t("Saved. Customers see the delivery option on your listings.", "Enregistré. Les clients voient l'option de livraison sur vos annonces.") : undefined} />
      <label className="flex items-center gap-2 text-sm font-medium text-zinc-900">
        <input type="checkbox" name="offers" checked={offers} onChange={(ev) => setOffers(ev.target.checked)} /> {t("I deliver orders myself", "Je livre moi-même les commandes")}
      </label>
      {offers ? (<>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Delivery fee (CAD)", "Frais de livraison ($ CA)")} name="fee" inputMode="decimal" defaultValue={defaults.fee} placeholder="15" required error={err("feeDollars")}
            hint={t("For rentals this covers drop-off and pick-up at the end. 0 = free delivery.", "Pour les locations, cela couvre la livraison et la reprise à la fin. 0 = livraison gratuite.")} />
          <Field label={t("Plus per km (optional, CAD)", "Plus par km (facultatif, $ CA)")} name="perKm" inputMode="decimal" defaultValue={defaults.perKm} placeholder="0.50" error={err("perKmDollars")}
            hint={mapped ? t("Charged per km from your store, rounded up.", "Facturé par km depuis votre boutique, arrondi à la hausse.") : t("Only used once addresses are on the map.", "Utilisé seulement une fois les adresses sur la carte.")} />
        </div>
        <Field label={t("How far you deliver (km, optional)", "Distance de livraison (km, facultatif)")} name="radiusKm" type="number" min={1} max={300} defaultValue={defaults.radiusKm} error={err("radiusKm")}
          hint={mapped ? t("Addresses within this distance of your store can choose delivery.", "Les adresses à cette distance de votre boutique peuvent choisir la livraison.") : t("Used once addresses are on the map; until then the towns below decide.", "Utilisé une fois les adresses sur la carte; d'ici là, les localités ci-dessous décident.")} />
        <div className="flex flex-col gap-1">
          <label htmlFor="cities" className="text-sm font-medium text-zinc-900">{t("Towns you deliver to", "Localités où vous livrez")}</label>
          <textarea id="cities" name="cities" rows={3} defaultValue={defaults.cities} className={inputClass} placeholder="Dieppe, Riverview, Shediac"
            aria-invalid={e.cities ? true : undefined} />
          <p className="text-xs text-zinc-500">{t("Separate with commas. Your own town is always included.", "Séparez par des virgules. Votre propre localité est toujours incluse.")}</p>
          {e.cities ? <p className="text-xs text-red-700">{e.cities}</p> : null}
        </div>
      </>) : null}
      <button type="submit" disabled={pending} className={buttonClass}>{pending ? t("Saving…", "Enregistrement…") : t("Save delivery settings", "Enregistrer la livraison")}</button>
    </form>
  );
}
