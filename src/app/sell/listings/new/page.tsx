import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { listCategories } from "@/modules/listings/service";
import { assistantEnabled } from "@/modules/listings/assistant";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { ListingForm } from "../listing-form";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Add an item", "Ajouter un article");

type SP = Promise<{ store?: string; give?: string }>;

async function NewListing({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/listings/new");
  const { store: storeId, give } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  if (!canManageListings(store.role)) redirect(`/sell/listings?store=${store.id}`);
  const categories = await listCategories();
  const t = translator(user.locale);

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-zinc-500"><Link href={`/sell/listings?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{give === "1" ? t("What are you giving away?", "Que donnez-vous?") : t("Add an item", "Ajouter un article")}</h1>
      </header>
      <ListingForm organizationId={store.id} categories={categories} photos={[]}
        defaults={give === "1" ? { rents: false, sells: false, gives: true, isLive: false } : { rents: true, sells: false, isLive: false }} assistant={assistantEnabled()} fr={user.locale === "fr-CA"} />
    </>
  );
}

export default function NewListingPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <NewListing searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
