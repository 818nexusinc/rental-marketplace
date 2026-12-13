import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { siteUrl } from "@/lib/env";
import { requestLocale } from "@/lib/locale";
import { pageBySlug } from "@/modules/content/content";
import { RichText } from "@/modules/content/rich-text";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await pageBySlug((await params).slug);
  if (!post || post.kind !== "post") return {};
  const title = post.title_en;
  const description = post.meta_description_en ?? undefined;
  return { title, description, alternates: { canonical: `/blog/${post.slug}` }, openGraph: { title, description, type: "article", publishedTime: post.published_at ?? undefined } };
}

async function PostInner({ params, searchParams }: Props) {
  const post = await pageBySlug((await params).slug);
  if (!post || post.kind !== "post") notFound();
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  const title = fr ? post.title_fr : post.title_en;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "BlogPosting", headline: title, datePublished: post.published_at, dateModified: post.updated_at,
        url: `${siteUrl().replace(/\/$/, "")}/blog/${post.slug}`, inLanguage: fr ? "fr-CA" : "en-CA" }} />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      {post.published_at ? <time dateTime={post.published_at} className="text-sm text-zinc-500">{new Date(post.published_at).toLocaleDateString(fr ? "fr-CA" : "en-CA", { dateStyle: "long" })}</time> : null}
      <RichText text={fr ? post.body_fr : post.body_en} />
    </main>
  );
}

export default function Post(props: Props) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-10 text-zinc-500">…</main>}><PostInner {...props} /></Suspense>;
}
