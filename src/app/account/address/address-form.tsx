"use client";

import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { ADDRESS_ERRORS, PROVINCES } from "@/modules/trust/address-schema";
import { saveAddressAction, type AddressState } from "./actions";

interface Initial { line1: string; line2: string; city: string; province: string; postalCode: string }

export function AddressForm({ initial, next, fr }: { initial: Initial; next: string; fr: boolean }) {
  const [state, action, pending] = useActionState<AddressState, FormData>(saveAddressAction, {});
  const t = (en: string, frText: string) => (fr ? frText : en);
  const label = "flex flex-col gap-1 text-sm font-medium text-zinc-900";
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className={label}>{t("Street address", "Adresse")}
        <input name="line1" required maxLength={200} autoComplete="address-line1" defaultValue={initial.line1} className={inputClass} />
      </label>
      <label className={label}>{t("Apartment, unit (optional)", "Appartement, unité (facultatif)")}
        <input name="line2" maxLength={200} autoComplete="address-line2" defaultValue={initial.line2} className={inputClass} />
      </label>
      <label className={label}>{t("Town or city", "Ville")}
        <input name="city" required maxLength={100} autoComplete="address-level2" defaultValue={initial.city} className={inputClass} />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className={label}>{t("Province", "Province")}
          <select name="province" defaultValue={initial.province || "NB"} autoComplete="address-level1" className={inputClass}>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className={label}>{t("Postal code", "Code postal")}
          <input name="postalCode" required maxLength={7} autoComplete="postal-code" defaultValue={initial.postalCode} placeholder="E1C 4B2" className={`${inputClass} w-32 uppercase`} />
        </label>
      </div>
      {state.error ? <p role="alert" className="text-sm text-red-700">{(ADDRESS_ERRORS[state.error] ?? ADDRESS_ERRORS.failed)[fr ? "fr" : "en"]}</p> : null}
      <button type="submit" disabled={pending} className={`${buttonClass} w-fit`}>{pending ? "…" : t("Save my address", "Enregistrer mon adresse")}</button>
    </form>
  );
}
