import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { itemShipping, packagingProfiles, shippingReadiness, shippingStatus } from "@/modules/shipping/prep";
import { getActiveStore } from "@/modules/vendors/service";
import { addBoxAction, deleteBoxAction, saveItemAction } from "./actions";

export const generateMetadata = localTitle("Shipping", "Expédition");

type SP = Promise<{ store?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  box_added: ["Box saved.", "Boîte enregistrée."], box_deleted: ["Box removed.", "Boîte retirée."], item_saved: ["Saved.", "Enregistré."],
  invalid_box: ["Give the box a name and its inside size in cm (up to 300).", "Donnez un nom à la boîte et ses dimensions intérieures en cm (jusqu'à 300)."],
  duplicate_box: ["You already have a box with that name.", "Vous avez déjà une boîte de ce nom."],
  needs_measurements: ["To ship an item, choose its box and enter its weight in kg.", "Pour expédier un article, choisissez sa boîte et entrez son poids en kg."],
  not_allowed: ["Only the owner, managers or warehouse staff can change shipping.", "Seuls le propriétaire, les gestionnaires ou l'entrepôt peuvent modifier l'expédition."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

async function Shipping({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/shipping");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const [boxes, readiness, items] = await Promise.all([packagingProfiles(store.id), shippingReadiness(store.id), itemShipping(store.id)]);
  const status = shippingStatus();
  const can = ["owner", "manager", "warehouse"].includes(store.role);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Shipping", "Expédition")}</h1>
        <p role="note" className="rounded-lg bg-warn-soft p-3 text-sm text-warn">{t("Shipping across Canada isn't switched on yet: customers can't choose it and no rates or labels are shown. You can get ready now by saving your boxes and which items can ship.",
          "L'expédition au Canada n'est pas encore activée : les clients ne peuvent pas la choisir et aucun tarif ni étiquette n'est affiché. Vous pouvez vous préparer en enregistrant vos boîtes et les articles expédiables.")}</p>
        {!status.on ? <p className="text-xs text-zinc-500">{t("Needs:", "Requis :")} {status.needs}</p> : null}
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}

      <section aria-labelledby="boxes" className="flex flex-col gap-3">
        <h2 id="boxes" className="text-lg font-semibold">{t("Your boxes", "Vos boîtes")}</h2>
        {boxes.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {boxes.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 p-3">
                <span><span className="font-medium">{b.name}</span> · {b.length_cm} × {b.width_cm} × {b.height_cm} cm{b.empty_weight_kg ? ` · ${b.empty_weight_kg} kg ${t("empty", "vide")}` : ""}</span>
                {can ? <form action={deleteBoxAction}><input type="hidden" name="organizationId" value={store.id} /><input type="hidden" name="boxId" value={b.id} /><button type="submit" className="text-danger">{t("Remove", "Retirer")}</button></form> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-zinc-600">{t("No boxes yet.", "Aucune boîte pour l'instant.")}</p>}
        {can ? (
          <form action={addBoxAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-5">
            <input type="hidden" name="organizationId" value={store.id} />
            <label className="flex flex-col gap-1 font-medium sm:col-span-2">{t("Name", "Nom")}<input name="name" required maxLength={60} placeholder={t("Medium box", "Boîte moyenne")} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Length cm", "Longueur cm")}<input name="length" required inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Width cm", "Largeur cm")}<input name="width" required inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Height cm", "Hauteur cm")}<input name="height" required inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium sm:col-span-2">{t("Empty weight kg (optional)", "Poids vide kg (facultatif)")}<input name="emptyWeight" inputMode="decimal" className={inputClass} /></label>
            <button type="submit" className={`${buttonClass} self-end sm:col-span-3 sm:justify-self-start`}>{t("Add box", "Ajouter la boîte")}</button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby="items" className="flex flex-col gap-3">
        <h2 id="items" className="text-lg font-semibold">{t("Items", "Articles")}</h2>
        <ul className="flex flex-col gap-2">
          {readiness.map((r) => {
            const s = items.get(r.product_id);
            return (
              <li key={r.product_id} className="rounded-xl border border-line p-3 text-sm">
                <form action={saveItemAction} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="organizationId" value={store.id} />
                  <input type="hidden" name="productId" value={r.product_id} />
                  <span className="min-w-40 flex-1 font-medium">{r.title}{r.missing.length ? <span className="ml-2 text-xs font-normal text-zinc-500">{t("missing:", "manque :")} {r.missing.map((m) => (m === "box" ? t("box", "boîte") : t("weight", "poids"))).join(", ")}</span> : null}</span>
                  <label className="flex flex-col gap-1">{t("Box", "Boîte")}
                    <select name="boxId" defaultValue={s?.packaging_profile_id ?? ""} disabled={!can} className={`${inputClass} w-auto`}>
                      <option value="">—</option>
                      {boxes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">{t("Weight kg", "Poids kg")}<input name="weight" inputMode="decimal" defaultValue={s?.item_weight_kg ?? ""} disabled={!can} className={`${inputClass} w-24`} /></label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="fragile" defaultChecked={s?.fragile} disabled={!can} />{t("Fragile", "Fragile")}</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="canShip" defaultChecked={s?.can_ship} disabled={!can} />{t("Can ship", "Expédiable")}</label>
                  {can ? <button type="submit" className="rounded-lg border border-line-strong px-3 py-2 font-medium">{t("Save", "Enregistrer")}</button> : null}
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export default function ShippingPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Shipping searchParams={searchParams} /></Suspense>
    </main>
  );
}
