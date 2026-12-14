import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { requestLocale } from "@/lib/locale";
import { GUIDES, type Guide } from "@/modules/content/guides";

export const metadata: Metadata = {
  title: "How it works",
  description: "How renting, buying, getting free items, asking for an item, renting out, selling and giving away work, step by step.",
  alternates: { canonical: "/how-it-works" },
};

const TONE: Record<Guide["tone"], { soft: string; solid: string; text: string; ring: string }> = {
  rent: { soft: "bg-rent-soft", solid: "bg-rent", text: "text-rent", ring: "border-rent/30" },
  buy: { soft: "bg-buy-soft", solid: "bg-buy", text: "text-buy", ring: "border-buy/30" },
  give: { soft: "bg-give-soft", solid: "bg-give", text: "text-give", ring: "border-give/30" },
  want: { soft: "bg-want-soft", solid: "bg-want", text: "text-want", ring: "border-want/30" },
  ink: { soft: "bg-fog", solid: "bg-ink", text: "text-ink", ring: "border-line-strong" },
};

async function HowItWorks({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const fr = (await requestLocale((await searchParams).lang)) === "fr-CA";
  const t = (x: { en: string; fr: string }) => (fr ? x.fr : x.en);
  const rent = GUIDES[0];
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "HowTo", name: t(rent.title), description: t(rent.intro),
        step: rent.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: t(s.title), text: t(s.body) })),
      }} />
      <header className="flex flex-col gap-4 py-6 sm:py-10">
        <p className="text-sm font-bold uppercase tracking-wider text-zinc-500">{fr ? "Guide" : "Guide"}</p>
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">{fr ? "Comment ça marche" : "How it works"}</h1>
        <p className="max-w-2xl text-lg text-zinc-600">{fr
          ? "Louer, acheter, obtenir gratuitement, demander, louer vos articles, vendre ou donner : voici chaque étape, en mots simples. Le paiement et les messages restent dans l'application, pour vous protéger."
          : "Renting, buying, getting things free, asking, renting out, selling or giving away: here's every step, in plain words. Payment and messages stay in the app, so you're protected."}</p>
      </header>

      <nav aria-label={fr ? "Choisissez ce que vous voulez faire" : "Choose what you want to do"} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {GUIDES.map((g) => {
          const tone = TONE[g.tone];
          return (
            <a key={g.id} href={`#${g.id}`} className={`press group flex items-start gap-4 rounded-2xl border p-5 transition-colors hover:border-ink ${tone.ring} ${tone.soft}`}>
              <span aria-hidden="true" className={`mt-1 size-3 shrink-0 rounded-full ${tone.solid}`} />
              <span className="flex flex-col gap-1">
                <span className={`text-lg font-bold ${tone.text}`}>{t(g.label)}</span>
                <span className="text-sm text-zinc-700">{t(g.intro)}</span>
              </span>
            </a>
          );
        })}
      </nav>

      {GUIDES.map((g) => {
        const tone = TONE[g.tone];
        return (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-h`} className="scroll-mt-24 border-t border-line pt-12 sm:pt-16">
            <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="flex flex-col gap-6 lg:col-span-8">
                <div className="flex flex-col gap-2">
                  <span className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider text-white ${tone.solid}`}>{t(g.label)}</span>
                  <h2 id={`${g.id}-h`} className="text-3xl font-bold leading-tight sm:text-4xl">{t(g.title)}</h2>
                  <p className="max-w-2xl text-lg text-zinc-600">{t(g.intro)}</p>
                </div>
                <ol className="relative flex flex-col gap-6 before:absolute before:bottom-4 before:left-5 before:top-4 before:w-px before:bg-line">
                  {g.steps.map((s, i) => (
                    <li key={i} className="relative flex gap-5">
                      <span aria-hidden="true" className={`relative z-10 grid size-10 shrink-0 place-items-center rounded-full text-base font-bold text-white ${tone.solid}`}>{i + 1}</span>
                      <div className="flex flex-col gap-1 pt-1.5">
                        <h3 className="text-lg font-semibold">{t(s.title)}</h3>
                        <p className="max-w-[70ch] text-zinc-700">{t(s.body)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {g.cta ? (
                  <Link href={`${g.cta.href}${fr ? (g.cta.href.includes("?") ? "&lang=fr" : "?lang=fr") : ""}`}
                    className={`press inline-flex h-12 w-fit items-center rounded-lg px-6 font-semibold text-white hover:opacity-90 ${tone.solid}`}>{t(g.cta.label)}</Link>
                ) : null}
              </div>
              {g.goodToKnow.length ? (
                <aside className="lg:col-span-4">
                  <div className={`flex flex-col gap-3 rounded-2xl p-6 lg:sticky lg:top-6 ${tone.soft}`}>
                    <h3 className={`font-bold ${tone.text}`}>{fr ? "Bon à savoir" : "Good to know"}</h3>
                    <ul className="flex flex-col gap-3 text-[15px] text-zinc-800">
                      {g.goodToKnow.map((x, i) => (
                        <li key={i} className="flex gap-2.5">
                          <svg viewBox="0 0 20 20" className={`mt-0.5 size-5 shrink-0 ${tone.text}`} fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                          <span>{t(x)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </aside>
              ) : null}
            </div>
          </section>
        );
      })}

      <section aria-labelledby="money-h" className="border-t border-line pt-12 sm:pt-16">
        <h2 id="money-h" className="text-3xl font-bold">{fr ? "L'argent, en un coup d'œil" : "Money at a glance"}</h2>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [{ en: "You pay", fr: "Vous payez" }, { en: "The listed price, plus HST. No booking or buyer fee. Free items cost nothing.", fr: "Le prix affiché, plus la TVH. Aucuns frais de réservation ou d'achat. Les articles gratuits ne coûtent rien." }],
            [{ en: "Deposits", fr: "Dépôts" }, { en: "A hold on the renter's card at pick-up, released after a good return. Only a staff case can take any of it.", fr: "Une retenue sur la carte du locataire à la cueillette, libérée après un bon retour. Seul un dossier traité par l'équipe peut en prélever une partie." }],
            [{ en: "Stores keep", fr: "Les boutiques gardent" }, { en: "90% of each order, paid to their bank through Stripe once the order is complete. No monthly fee.", fr: "90 % de chaque commande, versés à leur banque par Stripe une fois la commande terminée. Aucuns frais mensuels." }],
            [{ en: "Refunds", fr: "Remboursements" }, { en: "Full refund before the store's cancellation cutoff, half after it, none once picked up. Purchases: full refund until pick-up.", fr: "Remboursement complet avant l'échéance d'annulation, la moitié après, rien après la cueillette. Achats : remboursement complet jusqu'à la cueillette." }],
          ].map(([k, v]) => (
            <div key={k.en} className="rounded-2xl border border-line bg-white p-5">
              <dt className="font-bold">{t(k)}</dt>
              <dd className="mt-1 text-zinc-700">{t(v)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="my-12 flex flex-col items-start gap-4 rounded-3xl bg-ink p-8 text-white sm:my-16 sm:flex-row sm:items-center sm:justify-between sm:p-10">
        <div>
          <h2 className="text-2xl font-bold">{fr ? "D'autres questions?" : "More questions?"}</h2>
          <p className="mt-1 text-zinc-300">{fr ? "Notre FAQ répond à tout, par usage." : "Our FAQ answers everything, by what you want to do."}</p>
        </div>
        <Link href={fr ? "/faq?lang=fr" : "/faq"} className="press inline-flex h-12 items-center rounded-lg bg-white px-6 font-semibold text-ink hover:bg-zinc-100">
          {fr ? "Voir la FAQ" : "Read the FAQ"}</Link>
      </section>
    </>
  );
}

export default function Page(props: { searchParams: Promise<{ lang?: string }> }) {
  return (
    <main className="flex w-full flex-col gap-10 pb-10">
      <Suspense fallback={<p className="py-10 text-zinc-500">…</p>}><HowItWorks {...props} /></Suspense>
    </main>
  );
}
