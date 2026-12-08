"use client";

import { useActionState, useState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { toHandle } from "@/modules/sharing/links";
import { onboardVendor, type OnboardingState } from "./actions";

export function OnboardingForm({ siteUrl }: { siteUrl: string }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(onboardVendor, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [kind, setKind] = useState(v.kind ?? "individual");
  const [name, setName] = useState(v.displayName ?? "");
  const [handle, setHandle] = useState(v.handle ?? "");
  const [delivers, setDelivers] = useState(v.offersDelivery === "on");
  const shownHandle = handle || toHandle(name) || "your-store";

  return (
    <form action={action} className="flex flex-col gap-8">
      <FormMessage error={state.error} />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-semibold text-zinc-900">Who is selling?</legend>
        {[
          ["individual", "Just me", "You rent out or sell your own things. You won't be shown as a registered business."],
          ["sole_proprietor", "Sole proprietor", "You run an unincorporated business."],
          ["incorporated", "Incorporated business", "Your business is incorporated."],
        ].map(([value, label, help]) => (
          <label key={value} className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3">
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="mt-1" />
            <span><span className="font-medium text-zinc-900">{label}</span><br /><span className="text-sm text-zinc-600">{help}</span></span>
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-semibold text-zinc-900">Your store</legend>
        <Field label="Store name" name="displayName" value={name} onChange={(ev) => setName(ev.target.value)} required error={e.displayName} />
        {kind !== "individual" ? (
          <Field label="Registered business name" name="legalName" defaultValue={v.legalName} required error={e.legalName} hint="Used for verification and invoices. We check it before showing a business badge." />
        ) : null}
        <Field
          label="Store link"
          name="handle"
          value={handle}
          onChange={(ev) => setHandle(ev.target.value)}
          placeholder={toHandle(name) ?? "your-store"}
          error={e.handle}
          hint={<>Your followers will use <strong>{siteUrl.replace(/^https?:\/\//, "")}/v/{toHandle(shownHandle) ?? shownHandle}</strong></>}
        />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-zinc-900">How will customers get your items?</span>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="rents" defaultChecked={v.rents !== undefined ? v.rents === "on" : true} /> I rent things out</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sells" defaultChecked={v.sells === "on"} /> I sell things</label>
          {e.rents ? <p className="text-xs text-red-700">{e.rents[0]}</p> : null}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-semibold text-zinc-900">Pickup location</legend>
        <p className="-mt-2 text-sm text-zinc-600">Customers see only your city and province until they book. The street address is shared after a confirmed order.</p>
        <Field label="Street address" name="line1" defaultValue={v.line1} autoComplete="address-line1" required error={e.line1} />
        <Field label="Unit (optional)" name="line2" defaultValue={v.line2} autoComplete="address-line2" error={e.line2} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="City or town" name="city" defaultValue={v.city} autoComplete="address-level2" required error={e.city} />
          <div className="flex flex-col gap-1">
            <label htmlFor="province" className="text-sm font-medium text-zinc-900">Province</label>
            <select id="province" name="province" className={inputClass} defaultValue="NB"><option value="NB">New Brunswick</option></select>
          </div>
          <Field label="Postal code" name="postalCode" defaultValue={v.postalCode} autoComplete="postal-code" required error={e.postalCode} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="offersDelivery" checked={delivers} onChange={(ev) => setDelivers(ev.target.checked)} /> I can deliver locally
        </label>
        {delivers ? <Field label="Delivery distance (km)" name="deliveryRadiusKm" type="number" min={1} max={300} defaultValue={v.deliveryRadiusKm} error={e.deliveryRadiusKm} /> : null}
      </fieldset>

      <button type="submit" className={buttonClass} disabled={pending}>{pending ? "Creating your store…" : "Create my store"}</button>
    </form>
  );
}
