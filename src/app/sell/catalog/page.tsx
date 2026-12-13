import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listCatalogRequests, searchCatalog } from "@/modules/listings/catalog";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { requestProductAction } from "./actions";

export const generateMetadata = localTitle("Catalog", "Catalogue");
type SP = Promise<{ store?: string; q?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  requested: ["Request sent. We'll add it if it fits the catalog.", "Demande envoyée. Nous l'ajouterons si elle convient au catalogue."],
  too_short: ["Give the product a name.", "Donnez un nom au produit."], too_many: ["You have 20 open requests already.", "Vous avez déjà 20 demandes ouvertes."],
  not_allowed: ["Only the owner or a manager can do this.", "Seuls le propriétaire ou un gestionnaire peuvent faire cela."],
  contact_blocked: ["Not sent: remove phone numbers, emails and links.", "Non envoyé : retirez les numéros, courriels et liens."], failed: ["That didn't work.", "Cela n'a pas fonctionné."],
};
const STATUS: Record<string, [string, string]> = { open: ["Waiting", "En attente"], added: ["Added to the catalog", "Ajouté au catalogue"], declined: ["Not added", "Non ajouté"] };

async function Catalog({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/catalog");
  const { store: storeId, q = "", notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const can = canManageListings(store.role);
  const [items, requests] = await Promise.all([searchCatalog(q), listCatalogRequests(store.id)]);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Product catalog", "Catalogue de produits")}</h1>
        <p className="text-zinc-700">{t("Common products with their details filled in. Pick one, add your photos and price, and you're done.", "Des produits courants avec leurs détails déjà remplis. Choisissez-en un, ajoutez vos photos et votre prix, c'est fait.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      <form className="flex flex-wrap gap-2"><input type="hidden" name="store" value={store.id} />
        <input name="q" defaultValue={q} placeholder={t("Search by name, brand or model", "Chercher par nom, marque ou modèle")} className={`${inputClass} w-80`} />
        <button type="submit" className="rounded-lg border border-line px-4 py-2 font-semibold">{t("Search", "Chercher")}</button></form>
      {items.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
              <span className="font-semibold">{c.title}</span>
              <span className="text-zinc-600">{[c.brand, c.model].filter(Boolean).join(" · ")}{c.category ? ` · ${fr ? c.category.name_fr : c.category.name_en}` : ""}</span>
              {c.suggested_daily_cents ? <span className="text-zinc-600">{t("Typical rate", "Tarif courant")}: {formatCad(c.suggested_daily_cents, user.locale)}/{t("day", "jour")}</span> : null}
              {can ? <Link href={`/sell/listings/new?store=${store.id}&catalog=${c.id}`} className="mt-1 w-fit font-semibold text-rent underline">{t("List this", "Publier cet article")}</Link> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-zinc-600">{q ? t("Nothing in the catalog matches. Ask us to add it below.", "Rien ne correspond. Demandez-nous de l'ajouter ci-dessous.") : t("The catalog is empty for now.", "Le catalogue est vide pour l'instant.")}</p>}

      {can ? (
        <form action={requestProductAction} className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
          <input type="hidden" name="organizationId" value={store.id} />
          <h2 className="text-lg font-semibold sm:col-span-2">{t("Ask us to add a product", "Demander l'ajout d'un produit")}</h2>
          <label className="flex flex-col gap-1 font-medium">{t("Product", "Produit")}<input name="title" required maxLength={120} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Brand", "Marque")}<input name="brand" maxLength={60} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Model", "Modèle")}<input name="model" maxLength={60} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Note (optional)", "Note (facultatif)")}<input name="note" maxLength={500} className={inputClass} /></label>
          <button type="submit" className={`${buttonClass} w-fit sm:col-span-2`}>{t("Send request", "Envoyer")}</button>
        </form>
      ) : null}
      {requests.length ? (
        <section className="flex flex-col gap-2 text-sm"><h2 className="text-lg font-semibold">{t("Your requests", "Vos demandes")}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">{requests.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 p-3"><span>{r.title}</span><span className="text-zinc-600">{STATUS[r.status]?.[fr ? 1 : 0]}{r.staff_note ? ` · ${r.staff_note}` : ""}</span></li>))}</ul>
        </section>
      ) : null}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-6 py-10"><Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Catalog searchParams={searchParams} /></Suspense></main>;
}
