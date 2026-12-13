import Link from "next/link";
import { lowStock } from "@/modules/listings/catalog";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { publicStorageUrl } from "@/lib/supabase/public";
import { listMyListings } from "@/modules/listings/service";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { buttonClass } from "@/components/form";
import { translator } from "@/lib/i18n";
import { savedMessage, statusLabel } from "./status";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your listings", "Vos annonces");

type SP = Promise<{ store?: string; updated?: string }>;

async function Listings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/listings");
  const { store: storeId, updated } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const [listings, low] = await Promise.all([listMyListings(store.id), lowStock(store.id)]);
  const canEdit = canManageListings(store.role);
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const saved = savedMessage(updated, user.locale);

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

      {low.length ? (
        <section role="status" className="rounded-xl border border-warn/40 bg-warn-soft p-4 text-sm">
          <p className="font-semibold">{t("Running low", "Stock bas")}</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {low.map((l) => <li key={l.product_id}><Link href={`/sell/listings/${l.product_id}?store=${store.id}`} className="underline">{l.title}</Link>: {t(`${l.available} left (alert at ${l.threshold})`, `${l.available} restant(s) (alerte à ${l.threshold})`)}</li>)}
          </ul>
        </section>
      ) : null}

      {listings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">
          <p>{t("No items yet. Add your first one: it takes a couple of minutes and you get a link to share right away.", "Aucun article pour l'instant. Ajoutez le premier : ça prend quelques minutes et vous obtenez tout de suite un lien à partager.")}</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {listings.map((l) => {
            const rent = l.offers.find((o) => o.offer_type === "rent" && o.is_active);
            const sale = l.offers.find((o) => o.offer_type === "sale" && o.is_active);
            const status = statusLabel(l.status, user.locale);
            return (
              <li key={l.id}>
                <Link href={`/sell/listings/${l.id}?store=${store.id}`} className="flex items-center gap-4 p-4 hover:bg-zinc-50">
                  {l.photo_paths[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL
                    <img src={publicStorageUrl(l.photo_paths[0])} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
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
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
                </Link>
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
