import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requestLocale } from "@/lib/locale";
import { pageBySlug } from "@/modules/content/content";
import { RichText } from "@/modules/content/rich-text";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await pageBySlug((await params).slug);
  if (!page || page.kind !== "page") return {};
  return { title: page.title_en, description: page.meta_description_en ?? undefined, alternates: { canonical: `/p/${page.slug}` } };
}

async function InfoPageInner({ params, searchParams }: Props) {
  const page = await pageBySlug((await params).slug);
  if (!page || page.kind !== "page") notFound();
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr ? page.title_fr : page.title_en}</h1>
      <RichText text={fr ? page.body_fr : page.body_en} />
    </main>
  );
}

export default function InfoPage(props: Props) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-10 text-zinc-500">…</main>}><InfoPageInner {...props} /></Suspense>;
}
