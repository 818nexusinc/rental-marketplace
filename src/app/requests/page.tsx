import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { listCategories } from "@/modules/listings/service";
import { openRequests } from "@/modules/requests/service";
import { WANTS } from "@/modules/requests/schema";
import { RequestCard } from "./request-bits";

export const metadata: Metadata = { title: "Looking for", alternates: { canonical: "/requests" } };
type SP = Promise<{ q?: string; category?: string; want?: string; city?: string; lang?: string }>;
const WANT_LABEL = { rent: ["To rent", "À louer"], buy: ["To buy", "À acheter"], free: ["For free", "Gratuit"] } as const;

async function Requests({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const fr = (await requestLocale(sp.lang, user?.locale)) === "fr-CA";
  const want = WANTS.find((w) => w === sp.want) ?? "";
  const [items, categories] = await Promise.all([openRequests({ q: sp.q, category: sp.category, want, city: sp.city }), listCategories()]);
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr ? "Recherché" : "Looking for"}</h1>
          <p className="mt-2 text-zinc-600">{fr
            ? "Des gens près de chez vous cherchent ces articles. Vous en avez un? Répondez avec une annonce pour le louer, le vendre ou le donner."
            : "People nearby are looking for these. Have one? Answer with a listing to rent it out, sell it or give it away."}</p>
        </div>
        <Link href="/requests/new" className={buttonClass}>{fr ? "Demander un article" : "Ask for an item"}</Link>
      </header>
      <form className="flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={sp.q} placeholder={fr ? "Rechercher" : "Search"} className={`${inputClass} w-52`} />
        <select name="category" defaultValue={sp.category ?? ""} className={inputClass} aria-label={fr ? "Catégorie" : "Category"}>
          <option value="">{fr ? "Toutes les catégories" : "All categories"}</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}
        </select>
        <select name="want" defaultValue={want} className={inputClass} aria-label={fr ? "Type" : "Type"}>
          <option value="">{fr ? "Louer, acheter ou gratuit" : "Rent, buy or free"}</option>
          {WANTS.map((w) => <option key={w} value={w}>{WANT_LABEL[w][fr ? 1 : 0]}</option>)}
        </select>
        <input name="city" defaultValue={sp.city} placeholder={fr ? "Ville" : "Town"} className={`${inputClass} w-36`} />
        <button className="rounded-lg border border-line px-4 font-semibold">{fr ? "Filtrer" : "Filter"}</button>
        {user ? <Link href="/requests/mine" className="ml-auto self-center text-sm font-semibold text-rent underline">{fr ? "Mes demandes" : "My requests"}</Link> : null}
      </form>
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center text-zinc-600">
          <p>{fr ? "Aucune demande ne correspond pour l'instant." : "No requests match right now."}</p>
          <Link href="/requests/new" className="mt-2 inline-block font-semibold text-rent underline">{fr ? "Soyez le premier à demander" : "Be the first to ask"}</Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((r) => <RequestCard key={r.id} r={r} fr={fr} />)}</div>
      )}
    </>
  );
}

export default function RequestsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Requests searchParams={searchParams} /></Suspense>
    </main>
  );
}
