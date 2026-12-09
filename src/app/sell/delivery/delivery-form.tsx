"use client";

import { useActionState, useState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { saveDeliveryAction, type DeliveryFormState } from "./actions";

export interface DeliveryDefaults { offers: boolean; fee: string; perKm: string; radiusKm: string; cities: string }

export function DeliveryForm({ organizationId, defaults, mapped }: { organizationId: string; defaults: DeliveryDefaults; mapped: boolean }) {
  const [state, action, pending] = useActionState<DeliveryFormState, FormData>(saveDeliveryAction, {});
  const [offers, setOffers] = useState(defaults.offers);
  const e = state.errors ?? {};
  const err = (k: string) => (e[k] ? [e[k]] : undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage error={state.error} message={state.done ? "Saved. Customers see the delivery option on your listings." : undefined} />
      <label className="flex items-center gap-2 text-sm font-medium text-zinc-900">
        <input type="checkbox" name="offers" checked={offers} onChange={(ev) => setOffers(ev.target.checked)} /> I deliver orders myself
      </label>
      {offers ? (<>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Delivery fee (CAD)" name="fee" inputMode="decimal" defaultValue={defaults.fee} placeholder="15" required error={err("feeDollars")}
            hint="For rentals this covers drop-off and pick-up at the end. 0 = free delivery." />
          <Field label="Plus per km (optional, CAD)" name="perKm" inputMode="decimal" defaultValue={defaults.perKm} placeholder="0.50" error={err("perKmDollars")}
            hint={mapped ? "Charged per km from your store, rounded up." : "Only used once addresses are on the map."} />
        </div>
        <Field label="How far you deliver (km, optional)" name="radiusKm" type="number" min={1} max={300} defaultValue={defaults.radiusKm} error={err("radiusKm")}
          hint={mapped ? "Addresses within this distance of your store can choose delivery." : "Used once addresses are on the map; until then the towns below decide."} />
        <div className="flex flex-col gap-1">
          <label htmlFor="cities" className="text-sm font-medium text-zinc-900">Towns you deliver to</label>
          <textarea id="cities" name="cities" rows={3} defaultValue={defaults.cities} className={inputClass} placeholder="Dieppe, Riverview, Shediac"
            aria-invalid={e.cities ? true : undefined} />
          <p className="text-xs text-zinc-500">Separate with commas. Your own town is always included.</p>
          {e.cities ? <p className="text-xs text-red-700">{e.cities}</p> : null}
        </div>
      </>) : null}
      <button type="submit" disabled={pending} className={buttonClass}>{pending ? "Saving…" : "Save delivery settings"}</button>
    </form>
  );
}
