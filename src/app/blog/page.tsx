import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requestLocale } from "@/lib/locale";
import { publishedPages } from "@/modules/content/content";

export const metadata: Metadata = { title: "Blog", alternates: { canonical: "/blog" } };

async function BlogInner({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  const posts = await publishedPages("post");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr ? "Blogue" : "Blog"}</h1>
      {posts.length === 0 ? <p className="text-zinc-600">{fr ? "Aucun billet pour l'instant." : "No posts yet."}</p> : (
        <ul className="flex flex-col divide-y divide-line">
          {posts.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 py-4">
              <Link href={`/blog/${p.slug}${fr ? "?lang=fr" : ""}`} className="text-xl font-semibold text-ink hover:underline">{fr ? p.title_fr : p.title_en}</Link>
              {p.published_at ? <time dateTime={p.published_at} className="text-sm text-zinc-500">{new Date(p.published_at).toLocaleDateString(fr ? "fr-CA" : "en-CA", { dateStyle: "long" })}</time> : null}
              {(fr ? p.meta_description_fr : p.meta_description_en) ? <p className="text-zinc-700">{fr ? p.meta_description_fr : p.meta_description_en}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export default function Blog(props: { searchParams: Promise<{ lang?: string }> }) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-10 text-zinc-500">…</main>}><BlogInner {...props} /></Suspense>;
}
