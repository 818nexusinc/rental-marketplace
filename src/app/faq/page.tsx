import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { requestLocale } from "@/lib/locale";
import { publishedFaqs } from "@/modules/content/content";
import { FAQ_GROUPS } from "@/modules/content/guides";
import { FaqBrowser, type FaqItem, type FaqTab } from "./faq-browser";

export const metadata: Metadata = {
  title: "Questions and answers",
  description: "Answers about renting, buying, free items, wanted requests, renting out, selling, payments, deposits, safety and privacy.",
  alternates: { canonical: "/faq" },
};

const TONES: Record<string, string> = { rent: "bg-rent", buy: "bg-buy", free: "bg-give", wanted: "bg-want", sell: "bg-ink", trust: "bg-zinc-400", more: "bg-zinc-300" };

async function FaqPageInner({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  const t = (x: { en: string; fr: string }) => (fr ? x.fr : x.en);
  const extra = await publishedFaqs(null).catch(() => []);
  const tabs: FaqTab[] = FAQ_GROUPS.map((g) => ({ id: g.id, label: t(g.title), tone: TONES[g.id] ?? "bg-ink" }));
  const items: FaqItem[] = FAQ_GROUPS.flatMap((g) => g.items.map((i) => ({ q: t(i.q), a: t(i.a), group: g.id })));
  if (extra.length) {
    tabs.push({ id: "more", label: fr ? "Autres questions" : "More questions", tone: TONES.more });
    for (const f of extra) items.push({ q: fr ? f.question_fr : f.question_en, a: fr ? f.answer_fr : f.answer_en, group: "more" });
  }
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) }} />
      <header className="flex flex-col gap-2 pb-2 pt-8 sm:pt-12">
        <p className="text-sm font-bold uppercase tracking-wider text-zinc-500">FAQ</p>
        <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{fr ? "Questions et réponses" : "Questions and answers"}</h1>
        <p className="max-w-2xl text-lg leading-relaxed text-zinc-600">
          {fr
            ? `${items.length} réponses sur la location, l'achat, les dons, les demandes, la vente, l'argent et la sécurité.`
            : `${items.length} answers about renting, buying, free items, requests, selling, money and safety.`}{" "}
          <Link href={fr ? "/how-it-works?lang=fr" : "/how-it-works"} className="font-semibold text-rent underline underline-offset-2">{fr ? "Voir le guide étape par étape" : "See the step-by-step guide"}</Link>
        </p>
      </header>
      <FaqBrowser tabs={tabs} items={items} fr={fr} />
    </>
  );
}

export default function FaqPage(props: { searchParams: Promise<{ lang?: string }> }) {
  return (
    <main className="flex w-full flex-col gap-8 pb-16">
      <Suspense fallback={<p className="py-10 text-zinc-500">…</p>}><FaqPageInner {...props} /></Suspense>
    </main>
  );
}
