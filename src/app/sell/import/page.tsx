import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listCategories } from "@/modules/listings/service";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { Importer } from "./importer";

export const generateMetadata = localTitle("Import from Facebook Marketplace", "Importer de Facebook Marketplace");

type SP = Promise<{ store?: string }>;

async function ImportPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/import");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  if (!canManageListings(store.role)) {
    return <p className="text-sm text-zinc-600">{t("Only the store's owner or a manager can import listings.", "Seuls le propriétaire ou un gestionnaire peuvent importer des annonces.")}</p>;
  }
  const categories = (await listCategories()).map((c) => ({ slug: c.slug, name: fr ? c.name_fr : c.name_en }));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-zinc-500"><Link href={`/sell/listings?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Bring your Facebook Marketplace listings", "Apportez vos annonces Facebook Marketplace")}</h1>
        <p className="max-w-3xl text-zinc-600">{t("No retyping. Screenshot your listings, and we fill in the title, price, condition, description and photo. Everything comes in as a draft for you to check before it goes live.", "Rien à retaper. Faites une capture de vos annonces, et nous remplissons le titre, le prix, l'état, la description et la photo. Tout arrive en brouillon à vérifier avant la mise en ligne.")}</p>
      </header>
      <Importer organizationId={store.id} categories={categories} fr={fr} />
      <p className="max-w-3xl text-xs text-zinc-500">{t("We never ask for your Facebook password and don't connect to your Facebook account. Your listings stay on Facebook too; take them down there if you sell here.", "Nous ne demandons jamais votre mot de passe Facebook et ne nous connectons pas à votre compte. Vos annonces restent aussi sur Facebook; retirez-les là-bas si vous vendez ici.")}</p>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><ImportPage searchParams={searchParams} /></Suspense>
    </main>
  );
}
