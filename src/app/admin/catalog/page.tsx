import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { categoryFilters, listCatalogRequests, searchCatalog } from "@/modules/listings/catalog";
import { listCategories } from "@/modules/listings/service";
import { declineRequestAction, filterAction, saveCatalogProductAction } from "./actions";

export const metadata = { title: "Catalog", robots: { index: false } };
const NOTICES: Record<string, string> = { saved: "Catalog product saved.", declined: "Request declined.", filter_saved: "Filters updated.", invalid: "Check the fields.", not_allowed: "Your role can't change the catalog (admin or compliance)." };

async function Admin({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff("/admin/catalog");
  const { notice } = await searchParams;
  const [requests, items, categories, filters] = await Promise.all([listCatalogRequests(), searchCatalog("", true), listCategories(), categoryFilters()]);
  const catSelect = (name: string, value?: string) => (
    <select name={name} defaultValue={value} required className={inputClass}>{categories.map((c) => <option key={c.slug} value={c.slug}>{c.name_en}</option>)}</select>
  );
  const productFields = (d?: { title?: string; brand?: string | null; model?: string | null }) => (<>
    <input name="title" required defaultValue={d?.title} placeholder="Product" className={inputClass} />
    <input name="brand" defaultValue={d?.brand ?? ""} placeholder="Brand" className={inputClass} />
    <input name="model" defaultValue={d?.model ?? ""} placeholder="Model" className={inputClass} />
    <input name="daily" placeholder="Typical $/day" className={inputClass} />
    <textarea name="description" rows={2} placeholder="Description stores start from" className={`${inputClass} sm:col-span-2`} />
  </>);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Catalog and search filters</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Store requests ({requests.length})</h2>
        {requests.map((r) => (
          <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
            <p><strong>{r.title}</strong> {[r.brand, r.model].filter(Boolean).join(" · ")} · from {r.organizations?.display_name}{r.note ? ` · “${r.note}”` : ""}</p>
            <form action={saveCatalogProductAction} className="grid gap-2 sm:grid-cols-2"><input type="hidden" name="requestId" value={r.id} />{catSelect("category")}{productFields(r)}
              <button type="submit" className={`${buttonClass} w-fit`}>Add to catalog</button></form>
            <form action={declineRequestAction} className="flex flex-wrap gap-2"><input type="hidden" name="requestId" value={r.id} />
              <input name="note" placeholder="Why not (the store sees this)" className={inputClass} /><button type="submit" className="rounded-lg border border-line px-3 py-2">Decline</button></form>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Add a catalog product</h2>
        <form action={saveCatalogProductAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">{catSelect("category")}{productFields()}
          <button type="submit" className={`${buttonClass} w-fit`}>Add</button></form>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
          {items.map((c) => <li key={c.id} className="flex justify-between gap-2 p-3"><span>{c.title} <span className="text-zinc-500">{[c.brand, c.model].filter(Boolean).join(" · ")}</span></span><span className="text-zinc-500">{c.category?.name_en}{c.is_active ? "" : " · hidden"}</span></li>)}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Search filters by category</h2>
        <p className="text-sm text-zinc-600">Stores pick these values on their listings; shoppers filter by them when browsing a category.</p>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
          {filters.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span><strong>{f.label_en}</strong> / {f.label_fr} ({f.category_slug}) · {f.options.join(", ")}</span>
              <form action={filterAction}><input type="hidden" name="category" value={f.category_slug} /><input type="hidden" name="key" value={f.key} />
                <input type="hidden" name="labelEn" value={f.label_en} /><input type="hidden" name="labelFr" value={f.label_fr} /><input type="hidden" name="options" value={f.options.join(",")} />
                <button type="submit" name="delete" value="1" className="text-red-700 underline">Remove</button></form>
            </li>
          ))}
        </ul>
        <form action={filterAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-3">
          {catSelect("category")}
          <input name="key" required pattern="[a-z][a-z0-9_]{1,30}" placeholder="key (e.g. power_source)" className={inputClass} />
          <input name="labelEn" required placeholder="Label (English)" className={inputClass} />
          <input name="labelFr" required placeholder="Libellé (français)" className={inputClass} />
          <input name="options" required placeholder="Options, comma separated" className={`${inputClass} sm:col-span-2`} />
          <button type="submit" className={`${buttonClass} w-fit`}>Save filter</button>
        </form>
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Admin searchParams={searchParams} /></Suspense></main>;
}
