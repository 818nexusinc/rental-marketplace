import { inputClass } from "@/components/form";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { addonsAction, attachmentAction, attributesAction, codesAction, rentalExtrasAction, setExRentalAction } from "../actions";
import { categoryFilters, listingAttachments, productCodes } from "@/modules/listings/catalog";
import { getListingAddonsForEdit } from "@/modules/booking/store-terms";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { publicStorageUrl } from "@/lib/supabase/public";
import { centsToDollars } from "@/modules/listings/schema";
import { deletableListings, getMyListing, listCategories } from "@/modules/listings/service";
import { DeleteListing } from "../delete-listing";
import { defaultShareText } from "@/modules/sharing/links";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { listingStatusAction } from "../actions";
import { ListingForm } from "../listing-form";
import { savedMessage, statusLabel } from "../status";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Edit listing", "Modifier l'annonce");

type Params = Promise<{ id: string }>;
type SP = Promise<{ store?: string; saved?: string }>;

const smallButton = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-50";

async function EditListing({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { id } = await params;
  const user = await requireUser(`/sell/listings/${id}`);
  const { store: storeId, saved } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const listing = await getMyListing(store.id, id);
  if (!listing) notFound();
  const [categories, addons, codes, files, filters] = await Promise.all([listCategories(), getListingAddonsForEdit(listing.id), productCodes(listing.id),
    listingAttachments(listing.share_code), categoryFilters(listing.category?.slug ?? "__none")]);
  const fr = user.locale === "fr-CA";
  const canEdit = canManageListings(store.role);

  const rent = listing.offers.find((o) => o.offer_type === "rent");
  const sale = listing.offers.find((o) => o.offer_type === "sale");
  const status = statusLabel(listing.status, user.locale);
  const t = translator(user.locale);
  const savedText = savedMessage(saved, user.locale);
  const baseUrl = siteUrl();
  const isLive = listing.status === "published";
  const locked = listing.status === "rejected" || listing.status === "archived";
  const archived = listing.status === "archived";
  const canDelete = canEdit && (await deletableListings([listing.id])).has(listing.id);

  const statusButton = (action: "pause" | "resume" | "archive" | "restore", label: string) => (
    <form action={listingStatusAction}>
      <input type="hidden" name="organizationId" value={store.id} />
      <input type="hidden" name="productId" value={listing.id} />
      <button type="submit" name="action" value={action} className={smallButton}>{label}</button>
    </form>
  );

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell/listings?store=${store.id}`} className="underline">{t("Your listings", "Vos annonces")}</Link></p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{listing.title}</h1>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
        </div>
        {canEdit && archived ? (
          <div className="flex flex-col gap-3 rounded-xl bg-fog p-4 text-sm">
            <p>{t("Archived: hidden from everyone. Restore it as a draft to edit and publish it again.", "Archivée : masquée pour tout le monde. Restaurez-la en brouillon pour la modifier et la republier.")}{canDelete ? "" : t(" It has been rented, bought or given away here, so it's kept for the record and can't be deleted.", " Elle a déjà été louée, achetée ou donnée ici; elle est donc conservée au dossier et ne peut pas être supprimée.")}</p>
            <div className="flex flex-wrap gap-2">
              {statusButton("restore", t("Restore as a draft", "Restaurer en brouillon"))}
              {canDelete ? <DeleteListing storeId={store.id} productId={listing.id} view="archived" fr={fr} /> : null}
            </div>
          </div>
        ) : null}
        {canEdit && !locked ? (
          <div className="flex flex-wrap gap-2">
            <a href="#edit" className="inline-flex items-center rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-white">{t("Edit listing", "Modifier l'annonce")}</a>
            {isLive ? <a href={`/l/${listing.share_code}`} className={smallButton}>{t("View public page", "Voir la page publique")}</a> : null}
            {isLive || listing.status === "pending_review" ? statusButton("pause", t("Pause", "Mettre en pause")) : null}
            {listing.status === "paused" ? statusButton("resume", t("Resume", "Réactiver")) : null}
            {statusButton("archive", t("Archive", "Archiver"))}
            {canDelete ? <DeleteListing storeId={store.id} productId={listing.id} fr={fr} /> : null}
          </div>
        ) : null}
      </header>

      {savedText ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{savedText}</p>
      ) : null}

      {isLive ? (
        <section id="share" className="rounded-xl border border-zinc-200 p-5">
          <SharePanel
            baseUrl={baseUrl}
            target={{ kind: "listing", shareCode: listing.share_code }}
            text={defaultShareText(user.locale, {
              title: listing.title, vendorName: store.display_name,
              canRent: Boolean(rent?.is_active), canBuy: Boolean(sale?.is_active),
            })}
            imagePath={`/l/${listing.share_code}/opengraph-image`}
            locale={user.locale}
          framed={false}
          />
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium">{user.locale === "fr-CA" ? "Afficher sur votre propre site web" : "Show it on your own website"}</summary>
            <p className="mt-2 text-zinc-600">{user.locale === "fr-CA" ? "Copiez ce code dans votre site : il affiche une petite carte qui mène à cet article." : "Paste this code into your website: it shows a small card that links to this item."}</p>
            <textarea readOnly rows={3} className="mt-2 w-full rounded-lg border border-zinc-300 p-2 font-mono text-xs"
              value={`<iframe src="${baseUrl.replace(/\/$/, "")}/embed/l/${listing.share_code}${user.locale === "fr-CA" ? "?lang=fr" : ""}" width="360" height="112" style="border:0" loading="lazy" title="${listing.title.replace(/"/g, "&quot;")}"></iframe>`} />
          </details>
        </section>
      ) : null}

      {canEdit && sale?.is_active && (sale.sale_price_cents ?? 0) > 0 ? (
        <form action={setExRentalAction} className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
          <input type="hidden" name="productId" value={listing.id} />
          <input type="hidden" name="code" value={listing.share_code} />
          <input type="hidden" name="value" value={listing.ex_rental ? "0" : "1"} />
          <span>{listing.ex_rental
            ? (user.locale === "fr-CA" ? "Affiché comme ancien article de location, avec le nombre de locations ici." : "Shown to buyers as ex-rental, with how many times it was rented here.")
            : (user.locale === "fr-CA" ? "Vous vendez un article que vous louiez? Dites-le aux acheteurs." : "Selling something you used to rent out? Tell buyers.")}</span>
          <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium">{listing.ex_rental
            ? (user.locale === "fr-CA" ? "Retirer « ancien article de location »" : "Remove “ex-rental”")
            : (user.locale === "fr-CA" ? "Marquer comme ancien article de location" : "Mark as ex-rental")}</button>
        </form>
      ) : null}

      {canEdit && !locked && rent?.is_active ? (
        <form action={rentalExtrasAction} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
          <input type="hidden" name="organizationId" value={store.id} />
          <input type="hidden" name="productId" value={listing.id} />
          <h2 className="text-lg font-semibold">{t("More rental options", "Plus d'options de location")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 font-medium">{t("Price per month (30 days, optional)", "Prix au mois (30 jours, facultatif)")}
              <input name="monthlyRate" inputMode="decimal" defaultValue={centsToDollars(rent.monthly_rate_cents)} placeholder="$" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Cleaning and check time after each rental", "Temps d'entretien après chaque location")}
              <select name="bufferDays" defaultValue={String(rent.buffer_days ?? 0)} className={inputClass}>
                {[0, 1, 2, 3, 5, 7, 14].map((d) => <option key={d} value={d}>{d === 0 ? t("None", "Aucun") : t(`${d} day${d > 1 ? "s" : ""}`, `${d} jour${d > 1 ? "s" : ""}`)}</option>)}
              </select></label>
            <label className="flex flex-col gap-1 font-medium">{t("Late return fee per day (taken from the deposit)", "Frais de retard par jour (pris sur le dépôt)")}
              <input name="lateFee" inputMode="decimal" defaultValue={rent.late_fee_per_day_cents ? centsToDollars(rent.late_fee_per_day_cents) : ""} placeholder="$" className={inputClass} /></label>
          </div>
          <div>
            <p className="mb-2 font-medium">{t("Discounts for longer rentals", "Rabais pour les locations plus longues")}</p>
            {[0, 1, 2].map((i) => { const row = rent.duration_discounts?.[i]; return (
              <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                <input name={`durMin${i}`} type="number" min={2} max={365} defaultValue={row?.min_days ?? ""} className={`${inputClass} w-20`} aria-label={t("Minimum days", "Jours minimum")} />
                {t("days or more:", "jours ou plus :")}
                <input name={`durPct${i}`} type="number" min={1} max={50} defaultValue={row?.percent ?? ""} className={`${inputClass} w-20`} aria-label={t("Percent off", "Pourcentage de rabais")} /> % {t("off", "de rabais")}
              </div>); })}
          </div>
          <p className="text-zinc-500">{t("Seasonal prices and closed days are set for the whole store under Pricing and schedule.", "Les prix saisonniers et jours de fermeture se règlent pour toute la boutique dans Prix et horaire.")}</p>
          <button type="submit" className="w-fit rounded-lg bg-ink px-4 py-2 font-semibold text-white">{t("Save rental options", "Enregistrer les options")}</button>
        </form>
      ) : null}

      {canEdit && !locked ? (
        <section className="grid gap-4 lg:grid-cols-2">
          <form action={codesAction} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
            <input type="hidden" name="organizationId" value={store.id} />
            <input type="hidden" name="productId" value={listing.id} />
            <h2 className="text-lg font-semibold">{t("Codes and stock alert", "Codes et alerte de stock")}</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-1 font-medium">SKU<input name="sku" defaultValue={codes.sku ?? ""} maxLength={40} className={inputClass} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Barcode (UPC, EAN, Code 128)", "Code-barres (UPC, EAN, Code 128)")}<input name="barcode" defaultValue={codes.barcode ?? ""} maxLength={48} inputMode="numeric" className={inputClass} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Alert me at (units left)", "M'alerter à (unités restantes)")}<input name="lowStock" type="number" min={0} max={1000} defaultValue={codes.low_stock_threshold ?? ""} className={inputClass} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="rounded-lg bg-ink px-4 py-2 font-semibold text-white">{t("Save codes", "Enregistrer")}</button>
              <Link href={`/sell/labels?store=${store.id}&ids=${listing.id}`} className="font-semibold text-rent underline">{t("Print QR label", "Imprimer l'étiquette QR")}</Link>
            </div>
          </form>
          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
            <h2 className="text-lg font-semibold">{t("Files (manuals, size charts, guides)", "Fichiers (manuels, tableaux de tailles, guides)")}</h2>
            {files.length ? (
              <ul className="flex flex-col gap-1">{files.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2">
                  <a href={publicStorageUrl(f.path, "listing-files")} target="_blank" rel="noreferrer" className="underline">{f.title}</a>
                  <form action={attachmentAction}><input type="hidden" name="organizationId" value={store.id} /><input type="hidden" name="productId" value={listing.id} />
                    <button type="submit" name="remove" value={f.id} className="text-red-700 underline">{t("Remove", "Retirer")}</button></form>
                </li>))}</ul>
            ) : null}
            {files.length < 5 ? (
              <form action={attachmentAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="organizationId" value={store.id} />
                <input type="hidden" name="productId" value={listing.id} />
                <label className="flex flex-col gap-1">{t("Name", "Nom")}<input name="title" required maxLength={80} placeholder={t("e.g. User manual", "p. ex. Manuel d'utilisation")} className={inputClass} /></label>
                <input type="file" name="file" accept="application/pdf,image/*" required className="text-sm" />
                <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-semibold">{t("Add file", "Ajouter")}</button>
              </form>
            ) : null}
          </div>
          {filters.length ? (
            <form action={attributesAction} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm lg:col-span-2">
              <input type="hidden" name="organizationId" value={store.id} />
              <input type="hidden" name="productId" value={listing.id} />
              <h2 className="text-lg font-semibold">{t("Details shoppers filter by", "Détails pour les filtres de recherche")}</h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {filters.map((f) => (
                  <label key={f.key} className="flex flex-col gap-1 font-medium">{fr ? f.label_fr : f.label_en}
                    <select name={`attr_${f.key}`} defaultValue={codes.attributes[f.key] ?? ""} className={inputClass}>
                      <option value="">—</option>{f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select></label>
                ))}
              </div>
              <button type="submit" className="w-fit rounded-lg bg-ink px-4 py-2 font-semibold text-white">{t("Save details", "Enregistrer")}</button>
            </form>
          ) : null}
        </section>
      ) : null}

      {canEdit && !locked && rent?.is_active ? (
        <form action={addonsAction} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 text-sm">
          <input type="hidden" name="organizationId" value={store.id} />
          <input type="hidden" name="productId" value={listing.id} />
          <h2 className="text-lg font-semibold">{t("Add-ons", "Options")}</h2>
          <p className="text-zinc-600">{t("Extras renters can add: accessories, services (set-up, delivery help) or consumables. Add-ons aren't insurance.", "Extras que les locataires peuvent ajouter : accessoires, services (installation) ou consommables. Les options ne sont pas une assurance.")}</p>
          {Array.from({ length: 6 }, (_, i) => { const a = addons[i]; return (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:items-center">
              <input name={`addonName${i}`} defaultValue={a?.name ?? ""} maxLength={60} placeholder={i === 0 ? t("e.g. Extra battery", "p. ex. Batterie de rechange") : ""} className={inputClass} aria-label={t("Add-on name", "Nom de l'option")} />
              <input name={`addonPrice${i}`} defaultValue={a ? centsToDollars(a.price_cents) : ""} inputMode="decimal" placeholder="$" className={inputClass} aria-label={t("Price", "Prix")} />
              <label className="flex items-center gap-1.5"><input type="checkbox" name={`addonPerDay${i}`} defaultChecked={a?.per_day} />{t("per day", "par jour")}</label>
              <label className="flex items-center gap-1.5">{t("max", "max")}<input name={`addonMax${i}`} type="number" min={1} max={10} defaultValue={a?.max_quantity ?? 1} className={`${inputClass} w-16`} /></label>
            </div>); })}
          <button type="submit" className="w-fit rounded-lg bg-ink px-4 py-2 font-semibold text-white">{t("Save add-ons", "Enregistrer les options")}</button>
        </form>
      ) : null}

      {canEdit && !locked ? (
        <section id="edit" className="flex scroll-mt-40 flex-col gap-4">
        <h2 className="text-xl font-semibold">{t("Edit listing", "Modifier l'annonce")}</h2>
        <ListingForm
          organizationId={store.id}
          categories={categories}
          photos={listing.photo_paths.map((path) => ({ path, url: publicStorageUrl(path) }))}
          defaults={{
            productId: listing.id,
            category: listing.category?.slug,
            title: listing.title,
            description: listing.description,
            condition: listing.condition,
            brand: listing.brand ?? "",
            model: listing.model ?? "",
            rents: Boolean(rent?.is_active),
            dailyRate: centsToDollars(rent?.daily_rate_cents),
            weeklyRate: centsToDollars(rent?.weekly_rate_cents),
            deposit: rent?.deposit_cents ? centsToDollars(rent.deposit_cents) : "",
            minDays: rent ? String(rent.min_rental_days) : "1",
            bookingMode: rent?.booking_mode ?? "instant",
            sells: Boolean(sale?.is_active) && sale?.sale_price_cents !== 0,
            gives: Boolean(sale?.is_active) && sale?.sale_price_cents === 0,
            salePrice: centsToDollars(sale?.sale_price_cents),
            quantity: String(listing.pools[0]?.quantity_on_hand ?? 1),
            isLive: listing.status === "published" || listing.status === "pending_review",
          }}
          fr={user.locale === "fr-CA"}
        />
        </section>
      ) : (
        <p className="text-zinc-600">{locked ? t("This listing can no longer be changed.", "Cette annonce ne peut plus être modifiée.") : t("Only the store's owner or a manager can edit listings.", "Seuls le propriétaire ou un gestionnaire de la boutique peuvent modifier les annonces.")}</p>
      )}
    </>
  );
}

export default function EditListingPage(props: { params: Params; searchParams: SP }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <EditListing params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
