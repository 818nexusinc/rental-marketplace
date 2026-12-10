import Link from "next/link";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { assistantEnabled } from "@/modules/listings/assistant";
import { listCategories } from "@/modules/listings/service";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { SnapAndPost } from "./snap-and-post";

export const generateMetadata = localTitle("Post an item", "Publier un article");

type SP = Promise<{ store?: string; give?: string; mode?: string }>;

async function Post({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/post");
  const { store: storeId, give, mode } = await searchParams;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const stores = (await listMyOrganizations(user.id)).filter((s) => canManageListings(s.role) && s.status === "active");
  const store = stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
  const categories = (await listCategories()).map((c) => ({ slug: c.slug, name: fr ? c.name_fr : c.name_en }));
  const defaultMode = give === "1" || mode === "give" ? "give" : mode === "rent" ? "rent" : mode === "sell" ? "sell" : undefined;
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Post an item", "Publier un article")}</h1>
        <p className="text-zinc-600">{t("Snap a few photos and you're nearly done.", "Prenez quelques photos et c'est presque fini.")}</p>
        {store && stores.length > 1 ? <p className="text-sm text-zinc-500">{t(`Posting for ${store.display_name}`, `Publication pour ${store.display_name}`)}</p> : null}
      </header>
      <SnapAndPost organizationId={store?.id ?? null} categories={categories} assistant={assistantEnabled()} fr={fr} defaultMode={defaultMode} />
      <p className="text-sm text-zinc-500">
        {t("Need more options (deposits, weekly prices, several units)? ", "Besoin de plus d'options (dépôts, prix à la semaine, plusieurs unités)? ")}
        <Link href={store ? `/sell/listings/new?store=${store.id}` : "/sell/onboarding"} className="underline">{t("Use the full form", "Utiliser le formulaire complet")}</Link>
      </p>
    </>
  );
}

export default function PostPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-28 pt-8 sm:px-6">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Post searchParams={searchParams} /></Suspense>
    </main>
  );
}
