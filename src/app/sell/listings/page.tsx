import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { publicStorageUrl } from "@/lib/supabase/public";
import { listMyListings } from "@/modules/listings/service";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { buttonClass } from "@/components/form";
import { SAVED_MESSAGE, STATUS_LABEL } from "./status";

export const metadata = { title: "Your listings" };

type SP = Promise<{ store?: string; updated?: string }>;

async function Listings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/listings");
  const { store: storeId, updated } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const listings = await listMyListings(store.id);
  const canEdit = canManageListings(store.role);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Your listings</h1>
        </div>
        {canEdit ? <Link href={`/sell/listings/new?store=${store.id}`} className={buttonClass}>Add an item</Link> : null}
      </header>

      {updated && SAVED_MESSAGE[updated] ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{SAVED_MESSAGE[updated]}</p>
      ) : null}

      {listings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">
          <p>No items yet. Add your first one: it takes a couple of minutes and you get a link to share right away.</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {listings.map((l) => {
            const rent = l.offers.find((o) => o.offer_type === "rent" && o.is_active);
            const sale = l.offers.find((o) => o.offer_type === "sale" && o.is_active);
            const status = STATUS_LABEL[l.status];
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
                      {[rent?.daily_rate_cents != null ? `${formatCad(rent.daily_rate_cents)}/day` : null,
                        sale?.sale_price_cents === 0 ? "Free giveaway" : sale?.sale_price_cents != null ? `${formatCad(sale.sale_price_cents)} to buy` : null].filter(Boolean).join(" · ")}
                      {l.category ? ` · ${l.category.name_en}` : ""}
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
      <Suspense fallback={<p className="text-zinc-500">Loading your listings…</p>}>
        <Listings searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
