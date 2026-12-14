import Link from "next/link";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { assistantEnabled } from "@/modules/listings/assistant";
import { listCategories } from "@/modules/listings/service";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { getRequest } from "@/modules/requests/service";
import { SnapAndPost } from "./snap-and-post";

export const generateMetadata = localTitle("Post an item", "Publier un article");

type SP = Promise<{ store?: string; give?: string; mode?: string; request?: string }>;

async function Post({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/post");
  const { store: storeId, give, mode, request: requestId } = await searchParams;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const stores = (await listMyOrganizations(user.id)).filter((s) => canManageListings(s.role) && s.status === "active");
  const store = stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
  const categories = (await listCategories()).map((c) => ({ slug: c.slug, name: fr ? c.name_fr : c.name_en }));
  const asked = requestId ? await getRequest(requestId) : null;
  const forRequest = asked && asked.status === "open" && !asked.is_mine ? { id: asked.id, title: asked.title, category: asked.category_slug } : null;
  const defaultMode = give === "1" || mode === "give" ? "give" : mode === "rent" ? "rent" : mode === "sell" ? "sell" : undefined;
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Post an item", "Publier un article")}</h1>
        <p className="text-zinc-600">{t("Snap a few photos and you're nearly done.", "Prenez quelques photos et c'est presque fini.")}</p>
        {forRequest ? <p className="rounded-lg bg-fog p-3 text-sm">{t(`Answering a request: "${forRequest.title}". When you publish, we send your listing to the person who asked.`, `Réponse à une demande : « ${forRequest.title} ». À la publication, nous envoyons votre annonce à la personne.`)}</p> : null}
        {store && stores.length > 1 ? <p className="text-sm text-zinc-500">{t(`Posting for ${store.display_name}`, `Publication pour ${store.display_name}`)}</p> : null}
      </header>
      {forRequest ? null : (
        <Link href={store ? `/sell/import?store=${store.id}` : "/sell/onboarding"}
          className="group flex items-center gap-4 rounded-2xl bg-rent-soft/70 p-4 ring-1 ring-rent/15 transition hover:ring-rent/40">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1877F2] text-white">
            <svg viewBox="0 0 24 24" className="size-6" fill="currentColor"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" /></svg>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold text-ink">{t("Already listed on Facebook Marketplace?", "Déjà en vente sur Facebook Marketplace?")}</span>
            <span className="text-sm text-zinc-700">{t("Bring them all over in one click, photos included: no retyping.", "Apportez-les toutes en un clic, photos comprises : rien à retaper.")}</span>
          </span>
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-rent text-white transition-transform group-hover:translate-x-0.5">
            <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 10h11M11 5.5 15.5 10 11 14.5" /></svg>
          </span>
        </Link>
      )}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)] lg:items-start">
        <div className="flex min-w-0 max-w-3xl flex-col gap-6">
          <SnapAndPost organizationId={store?.id ?? null} categories={categories} assistant={assistantEnabled()} fr={fr} defaultMode={defaultMode} forRequest={forRequest} />
          <p className="text-sm text-zinc-500">
            {t("Need more options (deposits, weekly prices, several units)? ", "Besoin de plus d'options (dépôts, prix à la semaine, plusieurs unités)? ")}
            <Link href={store ? `/sell/listings/new?store=${store.id}` : "/sell/onboarding"} className="underline">{t("Use the full form", "Utiliser le formulaire complet")}</Link>
          </p>
        </div>
        <aside className="flex flex-col gap-4 rounded-2xl bg-fog p-5 text-sm lg:sticky lg:top-6">
          <h2 className="text-base font-semibold text-ink">{t("Photos that sell", "Des photos qui vendent")}</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-zinc-700">
            <li>{t("Daylight near a window beats a flash.", "La lumière du jour près d'une fenêtre vaut mieux qu'un flash.")}</li>
            <li>{t("Show the whole item first, then close-ups of any wear.", "Montrez d'abord l'article entier, puis les détails d'usure.")}</li>
            <li>{t("Photos show whole on the site, never cropped, so tall or wide shots are fine.", "Les photos s'affichent en entier, jamais rognées : verticales ou horizontales, c'est parfait.")}</li>
          </ul>
          <h2 className="text-base font-semibold text-ink">{t("What happens next", "La suite")}</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-zinc-700">
            <li>{t("Your listing goes live for people nearby.", "Votre annonce est visible pour les gens près de chez vous.")}</li>
            <li>{t("Messages and payment stay in the app; your contact details are never shown.", "Les messages et le paiement restent dans l'application; vos coordonnées ne sont jamais affichées.")}</li>
          </ul>
        </aside>
      </div>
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
