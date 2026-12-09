import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { DeliveryForm } from "./delivery-form";
import { translator } from "@/lib/i18n";
import { LoadingText } from "@/components/loading-text";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Delivery", "Livraison");

type SP = Promise<{ store?: string }>;

const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));

async function Delivery({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/delivery");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const { data } = await createSupabaseAdminClient().from("fulfilment_locations")
    .select("offers_local_delivery, delivery_flat_fee_cents, delivery_per_km_cents, delivery_radius_km, delivery_cities, addresses(city, location)")
    .eq("organization_id", store.id).eq("is_active", true).limit(1).maybeSingle();
  type R = { offers_local_delivery: boolean; delivery_flat_fee_cents: number | null; delivery_per_km_cents: number | null; delivery_radius_km: number | null;
    delivery_cities: string[]; addresses: { city: string; location: unknown } | null };
  const loc = data as unknown as R | null;
  if (!loc) redirect(`/sell?store=${store.id}`);
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const city = loc.addresses?.city;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Delivery", "Livraison")}</h1>
        <p className="text-zinc-700">
          {t(`Customers can always pick up from ${city ?? "your store"}. If you deliver yourself, set your fee and where you go, and customers in that area can choose delivery at checkout. The fee is yours: no commission is taken on it.`,
            `Les clients peuvent toujours récupérer leurs articles ${city ? `à ${city}` : "à votre boutique"}. Si vous livrez vous-même, indiquez vos frais et où vous allez; les clients de cette zone pourront choisir la livraison au paiement. Les frais sont à vous : aucune commission n'est prélevée.`)}
        </p>
      </header>
      {canManageListings(store.role) ? (
        <DeliveryForm organizationId={store.id} fr={fr} mapped={Boolean(loc.addresses?.location)} defaults={{
          offers: loc.offers_local_delivery, fee: dollars(loc.delivery_flat_fee_cents), perKm: dollars(loc.delivery_per_km_cents),
          radiusKm: loc.delivery_radius_km == null ? "" : String(loc.delivery_radius_km), cities: (loc.delivery_cities ?? []).join(", "),
        }} />
      ) : <p className="text-zinc-600">{t("Only the store's owner or a manager can change delivery.", "Seuls le propriétaire ou un gestionnaire de la boutique peuvent modifier la livraison.")}</p>}
    </div>
  );
}

export default function DeliveryPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Delivery searchParams={searchParams} /></Suspense>
    </main>
  );
}
