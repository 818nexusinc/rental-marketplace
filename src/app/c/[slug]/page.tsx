import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingCard } from "@/components/listing-card";
import { requestLocale } from "@/lib/locale";
import { listingCardsByCodes } from "@/modules/catalogue/browse";
import { collectionCodes, publishedCollections } from "@/modules/content/content";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };

async function find(slug: string) { return (await publishedCollections()).find((c) => c.slug === slug) ?? null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await find((await params).slug);
  if (!c) return {};
  return { title: c.title_en, description: c.description_en ?? undefined, alternates: { canonical: `/c/${c.slug}` } };
}

async function CollectionPageInner({ params, searchParams }: Props) {
  const c = await find((await params).slug);
  if (!c) notFound();
  const locale = await requestLocale((await searchParams).lang);
  const fr = locale === "fr-CA";
  const cards = await listingCardsByCodes(await collectionCodes(c.slug, 48));
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr ? c.title_fr : c.title_en}</h1>
        {(fr ? c.description_fr : c.description_en) ? <p className="max-w-2xl text-zinc-700">{fr ? c.description_fr : c.description_en}</p> : null}
      </header>
      {cards.length === 0 ? <p className="text-zinc-600">{fr ? "Rien ici pour l'instant." : "Nothing here yet."}</p> : (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 sm:gap-x-5">{cards.map((l) => <li key={l.share_code}><ListingCard listing={l} locale={locale} /></li>)}</ul>
      )}
    </main>
  );
}

export default function CollectionPage(props: Props) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-10 text-zinc-500">…</main>}><CollectionPageInner {...props} /></Suspense>;
}
