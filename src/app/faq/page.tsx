import { Suspense } from "react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { requestLocale } from "@/lib/locale";
import { publishedFaqs } from "@/modules/content/content";
import { RichText } from "@/modules/content/rich-text";

export const metadata: Metadata = { title: "Questions and answers", alternates: { canonical: "/faq" } };

async function FaqPageInner({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  const faqs = await publishedFaqs(null);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      {faqs.length ? <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: fr ? f.question_fr : f.question_en, acceptedAnswer: { "@type": "Answer", text: fr ? f.answer_fr : f.answer_en } })) }} /> : null}
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{fr ? "Questions et réponses" : "Questions and answers"}</h1>
      {faqs.length === 0 ? <p className="text-zinc-600">{fr ? "Bientôt." : "Coming soon."}</p> : (
        <div className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white">
          {faqs.map((f) => (
            <details key={f.id} className="group p-4">
              <summary className="cursor-pointer font-semibold text-ink">{fr ? f.question_fr : f.question_en}</summary>
              <div className="mt-2"><RichText text={fr ? f.answer_fr : f.answer_en} /></div>
            </details>
          ))}
        </div>
      )}
    </main>
  );
}

export default function FaqPage(props: { searchParams: Promise<{ lang?: string }> }) {
  return <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-10 text-zinc-500">…</main>}><FaqPageInner {...props} /></Suspense>;
}
