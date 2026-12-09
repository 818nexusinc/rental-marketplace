"use client";

import { useState } from "react";
import { inputClass } from "@/components/form";

/** Pick-up or delivery, with the address fields when delivery is chosen. Prices are shown as text from the server. */
export function DeliveryChoice({ fr, feeText, areaText, pickupText }: { fr: boolean; feeText: string; areaText: string; pickupText: string }) {
  const [method, setMethod] = useState<"pickup" | "delivery">("pickup");
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-zinc-900">{label}</label>
      <input id={name} name={name} className={inputClass} required={method === "delivery" && props.required !== false} {...props} />
    </div>
  );
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{fr ? "Prise en charge ou livraison" : "Pick-up or delivery"}</legend>
      <label className="flex items-start gap-2 text-sm text-zinc-900">
        <input type="radio" name="fulfilment" value="pickup" checked={method === "pickup"} onChange={() => setMethod("pickup")} className="mt-1" />
        <span>{pickupText}</span>
      </label>
      <label className="flex items-start gap-2 text-sm text-zinc-900">
        <input type="radio" name="fulfilment" value="delivery" checked={method === "delivery"} onChange={() => setMethod("delivery")} className="mt-1" />
        <span>{feeText}<span className="block text-xs text-zinc-500">{areaText}</span></span>
      </label>
      {method === "delivery" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("delivery_line1", fr ? "Adresse" : "Street address", { autoComplete: "address-line1", maxLength: 120 })}</div>
          <div className="sm:col-span-2">{field("delivery_line2", fr ? "App., unité (facultatif)" : "Apt, unit (optional)", { autoComplete: "address-line2", maxLength: 120, required: false })}</div>
          {field("delivery_city", fr ? "Ville" : "Town or city", { autoComplete: "address-level2", maxLength: 60 })}
          {field("delivery_postal", fr ? "Code postal" : "Postal code", { autoComplete: "postal-code", maxLength: 7, placeholder: "E1C 4B5" })}
          <input type="hidden" name="delivery_province" value="NB" />
        </div>
      ) : null}
    </fieldset>
  );
}
