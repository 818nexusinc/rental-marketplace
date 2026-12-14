import Link from "next/link";
import { FitImage } from "@/components/fit-image";
import { lowStock } from "@/modules/listings/catalog";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { publicStorageUrl } from "@/lib/supabase/public";
import { countArchivedListings, deletableListings, listMyListings } from "@/modules/listings/service";
import { listingStatusAction, publishAllDraftsAction } from "./actions";
import { DeleteListing } from "./delete-listing";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { buttonClass } from "@/components/form";
import { translator } from "@/lib/i18n";
import { savedMessage, statusLabel } from "./status";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your listings", "Vos annonces");

type SP = Promise<{ store?: string; updated?: string; view?: string; live?: string; review?: string; failed?: string }>;

async function Listings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/listings");
  const { store: storeId, updated, view: viewParam, live: liveN, review: reviewN, failed: failedN } = await searchParams;
  const view = viewParam === "archived" ? "archived" : "active";
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const [listings, low, archivedCount] = await Promise.all([listMyListings(store.id, view), lowStock(store.id), countArchivedListings(store.id)]);
  const deletable = view === "archived" ? await deletableListings(listings.map((l) => l.id)) : new Set<string>();
  const canEdit = canManageListings(store.role);
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const bulk = updated === "bulk"
    ? [Number(liveN) ? t(`${Number(liveN)} published`, `${Number(liveN)} publiée(s)`) : "",
       Number(reviewN) ? t(`${Number(reviewN)} sent for a quick review`, `${Number(reviewN)} envoyée(s) pour vérification`) : "",
       Number(failedN) ? t(`${Number(failedN)} need something before going live: open them to see what`, `${Number(failedN)} demandent un ajout avant la mise en ligne : ouvrez-les pour voir quoi`) : ""].filter(Boolean).join(" · ") || t("No drafts to publish.", "Aucun brouillon à publier.")
    : null;
  const saved = bulk ?? savedMessage(updated, user.locale);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your listings", "Vos annonces")}</h1>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/sell/catalog?store=${store.id}`} className="text-sm font-semibold text-rent underline">{t("List from the catalog", "Publier depuis le catalogue")}</Link>
            <Link href={`/sell/import?store=${store.id}`} className="text-sm font-semibold text-rent underline">{t("Import from Facebook", "Importer de Facebook")}</Link>
            <Link href={`/sell/labels?store=${store.id}`} className="text-sm font-semibold text-rent underline">{t("QR labels", "Étiquettes QR")}</Link>
            <Link href={`/sell/listings/new?store=${store.id}`} className={buttonClass}>{t("Add an item", "Ajouter un article")}</Link>
          </div>
        ) : null}
      </header>

      {saved ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{saved}</p>
      ) : null}

      {canEdit && view === "active" && listings.some((l) => l.status === "draft") ? (
        <form action={publishAllDraftsAction} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-fog p-4">
          <input type="hidden" name="organizationId" value={store.id} />
          <span className="text-sm">{t(`${listings.filter((l) => l.status === "draft").length} draft(s), for example from your Facebook import.`, `${listings.filter((l) => l.status === "draft").length} brouillon(s), par exemple de votre importation Facebook.`)}</span>
          <button type="submit" className="press inline-flex h-11 items-center rounded-full bg-ink px-5 font-semibold text-white">{t("Publish all drafts", "Publier tous les brouillons")}</button>
        </form>
      ) : null}

      {/* In use / Archived */}
      <nav aria-label={t("Which listings", "Quelles annonces")} className="flex gap-1 border-b border-line">
        {([["active", t("In use", "En cours")], ["archived", `${t("Archived", "Archivées")}${archivedCount ? ` (${archivedCount})` : ""}`]] as const).map(([key, label]) => (
          <Link key={key} href={`/sell/listings?store=${store.id}${key === "archived" ? "&view=archived" : ""}`} aria-current={view === key ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${view === key ? "border-ink text-ink" : "border-transparent text-zinc-500 hover:text-ink"}`}>{label}</Link>
        ))}
      </nav>

      {view === "active" && low.length ? (
        <section role="status" className="rounded-xl border border-warn/40 bg-warn-soft p-4 text-sm">
          <p className="font-semibold">{t("Running low", "Stock bas")}</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {low.map((l) => <li key={l.product_id}><Link href={`/sell/listings/${l.product_id}?store=${store.id}`} className="underline">{l.title}</Link>: {t(`${l.available} left (alert at ${l.threshold})`, `${l.available} restant(s) (alerte à ${l.threshold})`)}</li>)}
          </ul>
        </section>
      ) : null}

      {listings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">
          <p>{view === "archived"
            ? t("Nothing archived. Archived listings are hidden from everyone and can be restored any time.", "Rien d'archivé. Les annonces archivées sont masquées pour tout le monde et peuvent être restaurées en tout temps.")
            : t("No items yet. Add your first one: it takes a couple of minutes and you get a link to share right away.", "Aucun article pour l'instant. Ajoutez le premier : ça prend quelques minutes et vous obtenez tout de suite un lien à partager.")}</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {listings.map((l) => {
            const rent = l.offers.find((o) => o.offer_type === "rent" && o.is_active);
            const sale = l.offers.find((o) => o.offer_type === "sale" && o.is_active);
            const status = statusLabel(l.status, user.locale);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 hover:bg-zinc-50 sm:flex-nowrap">
                <Link href={`/sell/listings/${l.id}?store=${store.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                  {l.photo_paths[0] ? (
                    <FitImage src={publicStorageUrl(l.photo_paths[0])} alt="" className="h-16 w-16 shrink-0 rounded-lg" />
                  ) : (
                    <div className="h-16 w-16 shrink-0 rounded-lg bg-zinc-100" aria-hidden="true" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate font-medium text-zinc-900">{l.title}</span>
                    <span className="text-sm text-zinc-600">
                      {[rent?.daily_rate_cents != null ? `${formatCad(rent.daily_rate_cents, user.locale)}${t("/day", "/jour")}` : null,
                        sale?.sale_price_cents === 0 ? t("Free giveaway", "Don gratuit") : sale?.sale_price_cents != null ? (fr ? `${formatCad(sale.sale_price_cents, user.locale)} à l'achat` : `${formatCad(sale.sale_price_cents)} to buy`) : null].filter(Boolean).join(" · ")}
                      {l.category ? ` · ${fr ? l.category.name_fr : l.category.name_en}` : ""}
                    </span>
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
                  {canEdit && view === "active" ? (
                    <Link href={`/sell/listings/${l.id}?store=${store.id}#edit`} className="rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold hover:border-ink">{t("Edit", "Modifier")}</Link>
                  ) : null}
                  {canEdit && view === "archived" ? (
                    <>
                      <form action={listingStatusAction}>
                        <input type="hidden" name="organizationId" value={store.id} />
                        <input type="hidden" name="productId" value={l.id} />
                        <button type="submit" name="action" value="restore" className="rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold hover:border-ink">{t("Restore", "Restaurer")}</button>
                      </form>
                      {deletable.has(l.id) ? <DeleteListing storeId={store.id} productId={l.id} view="archived" fr={fr} /> : null}
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ListingsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <Listings searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
