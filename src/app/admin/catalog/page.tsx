import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { categoryFilters, listCatalogRequests, searchCatalog } from "@/modules/listings/catalog";
import { listCategories } from "@/modules/listings/service";
import { declineRequestAction, filterAction, saveCatalogProductAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Catalog", robots: { index: false } };
const NOTICES: Record<string, [string, string]> = {
  saved: ["Catalog product saved.", "Produit du catalogue enregistré."], declined: ["Request declined.", "Demande refusée."], filter_saved: ["Filters updated.", "Filtres mis à jour."],
  invalid: ["Check the fields.", "Vérifiez les champs."], not_allowed: ["Your role can't change the catalog (admin or compliance).", "Votre rôle ne permet pas de modifier le catalogue (administration ou conformité)."],
};

async function Admin({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff("/admin/catalog");
  const { fr, t } = await staffT();
  const { notice } = await searchParams;
  const [requests, items, categories, filters] = await Promise.all([listCatalogRequests(), searchCatalog("", true), listCategories(), categoryFilters()]);
  const catSelect = (name: string, value?: string) => (
    <select name={name} defaultValue={value} required className={inputClass}>{categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}</select>
  );
  const productFields = (d?: { title?: string; brand?: string | null; model?: string | null }) => (<>
    <input name="title" required defaultValue={d?.title} placeholder={t("Product", "Produit")} className={inputClass} />
    <input name="brand" defaultValue={d?.brand ?? ""} placeholder={t("Brand", "Marque")} className={inputClass} />
    <input name="model" defaultValue={d?.model ?? ""} placeholder={t("Model", "Modèle")} className={inputClass} />
    <input name="daily" placeholder={t("Typical $/day", "$/jour habituel")} className={inputClass} />
    <textarea name="description" rows={2} placeholder={t("Description stores start from", "Description de départ pour les boutiques")} className={`${inputClass} sm:col-span-2`} />
  </>);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Catalog and search filters", "Catalogue et filtres de recherche")}</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Store requests", "Demandes des boutiques")} ({requests.length})</h2>
        {requests.map((r) => (
          <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
            <p><strong>{r.title}</strong> {[r.brand, r.model].filter(Boolean).join(" · ")} · {t("from", "de")} {r.organizations?.display_name}{r.note ? ` · “${r.note}”` : ""}</p>
            <form action={saveCatalogProductAction} className="grid gap-2 sm:grid-cols-2"><input type="hidden" name="requestId" value={r.id} />{catSelect("category")}{productFields(r)}
              <button type="submit" className={`${buttonClass} w-fit`}>{t("Add to catalog", "Ajouter au catalogue")}</button></form>
            <form action={declineRequestAction} className="flex flex-wrap gap-2"><input type="hidden" name="requestId" value={r.id} />
              <input name="note" placeholder={t("Why not (the store sees this)", "Pourquoi pas (la boutique le voit)")} className={inputClass} /><button type="submit" className="rounded-lg border border-line px-3 py-2">{t("Decline", "Refuser")}</button></form>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Add a catalog product", "Ajouter un produit au catalogue")}</h2>
        <form action={saveCatalogProductAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">{catSelect("category")}{productFields()}
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Add", "Ajouter")}</button></form>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
          {items.map((c) => <li key={c.id} className="flex justify-between gap-2 p-3"><span>{c.title} <span className="text-zinc-500">{[c.brand, c.model].filter(Boolean).join(" · ")}</span></span><span className="text-zinc-500">{c.category?.name_en}{c.is_active ? "" : t(" · hidden", " · masqué")}</span></li>)}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Search filters by category", "Filtres de recherche par catégorie")}</h2>
        <p className="text-sm text-zinc-600">{t("Stores pick these values on their listings; shoppers filter by them when browsing a category.", "Les boutiques choisissent ces valeurs sur leurs annonces; les acheteurs filtrent avec elles en parcourant une catégorie.")}</p>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
          {filters.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span><strong>{f.label_en}</strong> / {f.label_fr} ({f.category_slug}) · {f.options.join(", ")}</span>
              <form action={filterAction}><input type="hidden" name="category" value={f.category_slug} /><input type="hidden" name="key" value={f.key} />
                <input type="hidden" name="labelEn" value={f.label_en} /><input type="hidden" name="labelFr" value={f.label_fr} /><input type="hidden" name="options" value={f.options.join(",")} />
                <button type="submit" name="delete" value="1" className="text-red-700 underline">{t("Remove", "Retirer")}</button></form>
            </li>
          ))}
        </ul>
        <form action={filterAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-3">
          {catSelect("category")}
          <input name="key" required pattern="[a-z][a-z0-9_]{1,30}" placeholder={t("key (e.g. power_source)", "clé (p. ex. power_source)")} className={inputClass} />
          <input name="labelEn" required placeholder={t("Label (English)", "Libellé (anglais)")} className={inputClass} />
          <input name="labelFr" required placeholder="Libellé (français)" className={inputClass} />
          <input name="options" required placeholder={t("Options, comma separated", "Options, séparées par des virgules")} className={`${inputClass} sm:col-span-2`} />
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Save filter", "Enregistrer le filtre")}</button>
        </form>
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Admin searchParams={searchParams} /></Suspense></main>;
}
