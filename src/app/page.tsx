import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import type { Locale } from "@/modules/sharing/format";

type Text = { en: string; fr: string };

const pillars: { title: Text; body: Text }[] = [
  {
    title: { en: "Rent or buy on one page", fr: "Louer ou acheter sur une seule page" },
    body: {
      en: "Every item can be offered for rent, for sale, or both, with live availability so nothing is double-booked.",
      fr: "Chaque article peut être offert en location, en vente ou les deux, avec les disponibilités en direct pour éviter les doubles réservations.",
    },
  },
  {
    title: { en: "Verified people and businesses", fr: "Des personnes et des entreprises vérifiées" },
    body: {
      en: "Checks scale with the transaction: email and phone for small orders, ID for valuable rentals, business checks for vendors.",
      fr: "Les vérifications suivent la valeur de la transaction : courriel et téléphone pour les petites commandes, pièce d'identité pour les locations de valeur, vérification d'entreprise pour les vendeurs.",
    },
  },
  {
    title: { en: "Clear protection, plainly labelled", fr: "Une protection claire, bien identifiée" },
    body: {
      en: "Deposits, vendor insurance and transaction insurance are different things, and each order shows exactly which apply.",
      fr: "Le dépôt de garantie, l'assurance du vendeur et l'assurance de la transaction sont des choses différentes, et chaque commande indique exactement ce qui s'applique.",
    },
  },
  {
    title: { en: "Local pickup and delivery", fr: "Cueillette et livraison locales" },
    body: {
      en: "Vendors set pickup locations and delivery zones. Courier shipping follows in a later phase.",
      fr: "Les vendeurs choisissent leurs lieux de cueillette et leurs zones de livraison. L'expédition par messagerie viendra plus tard.",
    },
  },
];

const protectionTerms: { term: Text; meaning: Text }[] = [
  {
    term: { en: "Security deposit", fr: "Dépôt de garantie" },
    meaning: { en: "A refundable hold on your card. It is not insurance.", fr: "Une retenue remboursable sur votre carte. Ce n'est pas une assurance." },
  },
  {
    term: { en: "Vendor insurance", fr: "Assurance du vendeur" },
    meaning: { en: "The vendor's own policy. It does not automatically cover your order.", fr: "La police du vendeur lui-même. Elle ne couvre pas automatiquement votre commande." },
  },
  {
    term: { en: "Insured order", fr: "Commande assurée" },
    meaning: {
      en: "Shown only when an insurer has confirmed coverage for that specific order.",
      fr: "Affiché seulement lorsqu'un assureur a confirmé la couverture de cette commande précise.",
    },
  },
];

function HomeContent({ locale }: { locale: Locale }) {
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  return (
    <>
      <header className="flex flex-col gap-4">
        <p className="text-sm font-medium uppercase tracking-wide text-emerald-700">{fr ? "En développement · Canada" : "In development · Canada"}</p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl">
          {fr
            ? "Louez ou achetez ce qu'il vous faut auprès de personnes et d'entreprises vérifiées près de chez vous."
            : "Rent or buy what you need from verified people and businesses near you."}
        </h1>
        <p className="max-w-2xl text-lg text-zinc-600">
          {fr
            ? "Un marché pour l'équipement de fête, les outils, le matériel et plus encore, fondé sur une confiance vérifiable et des prix connus avant de payer."
            : "A marketplace for party gear, tools, equipment and more, built around trust you can check and prices you can see before you pay."}
        </p>
        <form action="/browse" method="get" role="search" className="flex max-w-xl gap-2">
          <label htmlFor="home-q" className="sr-only">{fr ? "Rechercher des articles" : "Search items"}</label>
          <input id="home-q" name="q" type="search" placeholder={fr ? "Tente, perceuse, projecteur…" : "Tent, drill, projector…"}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-600" />
          {fr ? <input type="hidden" name="lang" value="fr" /> : null}
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">{fr ? "Rechercher" : "Search"}</button>
        </form>
        <p className="text-sm">
          <Link href={fr ? "/browse?lang=fr" : "/browse"} className="text-emerald-800 underline">
            {fr ? "Tout parcourir au Nouveau-Brunswick" : "Browse everything in New Brunswick"}
          </Link>
          {" · "}
          <Link href="/give" className="text-emerald-800 underline">
            {fr ? "Donnez ce dont vous ne vous servez plus" : "Give away what you no longer use"}
          </Link>
        </p>
      </header>

      <section aria-labelledby="pillars" className="flex flex-col gap-6">
        <h2 id="pillars" className="text-xl font-semibold text-zinc-900">{fr ? "Ce que fait la première version" : "What the first release does"}</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {pillars.map((p) => (
            <li key={p.title.en} className="rounded-xl border border-zinc-200 p-5">
              <h3 className="font-medium text-zinc-900">{t(p.title)}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-600">{t(p.body)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="protection" className="flex flex-col gap-4">
        <h2 id="protection" className="text-xl font-semibold text-zinc-900">{fr ? "Comment nous parlons de protection" : "How we talk about protection"}</h2>
        <dl className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
          {protectionTerms.map((x) => (
            <div key={x.term.en} className="grid gap-1 p-5 sm:grid-cols-3">
              <dt className="font-medium text-zinc-900">{t(x.term)}</dt>
              <dd className="text-sm leading-6 text-zinc-600 sm:col-span-2">{t(x.meaning)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

async function LocalizedHome() {
  const user = await getCurrentUser().catch(() => null);
  return <HomeContent locale={await requestLocale(null, user?.locale)} />;
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-16 px-6 py-16">
      <Suspense fallback={<HomeContent locale="en-CA" />}>
        <LocalizedHome />
      </Suspense>
    </main>
  );
}
