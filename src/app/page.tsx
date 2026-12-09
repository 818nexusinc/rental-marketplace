import Link from "next/link";

const pillars = [
  { title: "Rent or buy on one page", body: "Every item can be offered for rent, for sale, or both, with live availability so nothing is double-booked." },
  { title: "Verified people and businesses", body: "Checks scale with the transaction: email and phone for small orders, ID for valuable rentals, business checks for vendors." },
  { title: "Clear protection, plainly labelled", body: "Deposits, vendor insurance and transaction insurance are different things, and each order shows exactly which apply." },
  { title: "Local pickup and delivery", body: "Vendors set pickup locations and delivery zones. Courier shipping follows in a later phase." },
];

const protectionTerms = [
  { term: "Security deposit", meaning: "A refundable hold on your card. It is not insurance." },
  { term: "Vendor insurance", meaning: "The vendor's own policy. It does not automatically cover your order." },
  { term: "Insured order", meaning: "Shown only when an insurer has confirmed coverage for that specific order." },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-16 px-6 py-16">
      <header className="flex flex-col gap-4">
        <p className="text-sm font-medium uppercase tracking-wide text-emerald-700">In development · Canada</p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl">
          Rent or buy what you need from verified people and businesses near you.
        </h1>
        <p className="max-w-2xl text-lg text-zinc-600">
          A marketplace for party gear, tools, equipment and more, built around trust you can check and
          prices you can see before you pay.
        </p>
        <form action="/browse" method="get" role="search" className="flex max-w-xl gap-2">
          <label htmlFor="home-q" className="sr-only">Search items</label>
          <input id="home-q" name="q" type="search" placeholder="Tent, drill, projector…"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-600" />
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">Search</button>
        </form>
        <p className="text-sm"><Link href="/browse" className="text-emerald-800 underline">Browse everything in New Brunswick</Link></p>
      </header>

      <section aria-labelledby="pillars" className="flex flex-col gap-6">
        <h2 id="pillars" className="text-xl font-semibold text-zinc-900">What the first release does</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {pillars.map((p) => (
            <li key={p.title} className="rounded-xl border border-zinc-200 p-5">
              <h3 className="font-medium text-zinc-900">{p.title}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-600">{p.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="protection" className="flex flex-col gap-4">
        <h2 id="protection" className="text-xl font-semibold text-zinc-900">How we talk about protection</h2>
        <dl className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
          {protectionTerms.map((t) => (
            <div key={t.term} className="grid gap-1 p-5 sm:grid-cols-3">
              <dt className="font-medium text-zinc-900">{t.term}</dt>
              <dd className="text-sm leading-6 text-zinc-600 sm:col-span-2">{t.meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
