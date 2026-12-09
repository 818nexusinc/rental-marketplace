import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { stars } from "@/modules/reviews/schema";
import { myCustomerRatings, myPassport } from "@/modules/trust/track-record";
import { passportSummary } from "@/modules/trust/track-record-format";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your Trust Passport", "Votre passeport de confiance", { robots: { index: false } });

/** What stores see about the customer when they book, and each store's rating with its note. */
async function Passport() {
  const user = await requireUser("/account/passport");
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const [p, ratings] = await Promise.all([myPassport(), myCustomerRatings()]);
  const s = p ? passportSummary(p, fr) : null;
  const when = (iso: string) => new Date(iso).toLocaleDateString(user.locale, { timeZone: "America/Moncton", year: "numeric", month: "short", day: "numeric" });
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href="/account" className="underline">{t("Account", "Compte")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your Trust Passport", "Votre passeport de confiance")}</h1>
        <p className="text-zinc-700">{t(
          "When you book or claim something, the store sees this summary: which checks you've passed (never your documents), your past orders, and how other stores rated you.",
          "Quand vous réservez ou réclamez un article, la boutique voit ce résumé : les vérifications réussies (jamais vos documents), vos commandes passées et les notes des autres boutiques.")}</p>
      </header>

      {s && p ? (
        <section aria-labelledby="seen" className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
          <h2 id="seen" className="font-semibold text-zinc-900">{t("What stores see", "Ce que voient les boutiques")}</h2>
          <p className="text-sm"><span className="font-medium text-zinc-900">{p.customer_name ?? t("Customer", "Client")}</span> · {s.checks}</p>
          <p className="text-sm text-zinc-600">{s.history}</p>
          {s.flags.length ? <p className="text-sm text-amber-800">{s.flags.join(" · ")}</p> : null}
          <p className="text-xs text-zinc-500">
            <Link href="/account/verify" className="text-emerald-800 underline">{t("Add checks", "Ajouter des vérifications")}</Link>
            {t(" to help stores say yes faster.", " pour aider les boutiques à accepter plus vite.")}
          </p>
        </section>
      ) : null}

      <section aria-labelledby="ratings" className="flex flex-col gap-3">
        <h2 id="ratings" className="text-xl font-semibold text-zinc-900">{t("Stores' ratings of you", "Notes des boutiques à votre sujet")}</h2>
        <p className="text-sm text-zinc-600">{t(
          "After a completed order, the store can rate you once. Other stores see only the average; the notes are shown to you and our team. Ratings never block you on their own.",
          "Après une commande terminée, la boutique peut vous noter une fois. Les autres boutiques voient seulement la moyenne; les commentaires ne sont visibles que par vous et notre équipe. Une note ne vous bloque jamais à elle seule.")}</p>
        {ratings.length === 0 ? <p className="text-zinc-600">{t("No ratings yet.", "Aucune note pour l'instant.")}</p> : (
          <ul className="flex flex-col gap-2">
            {ratings.map((r) => (
              <li key={r.order_number} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-3 text-sm">
                <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium text-zinc-900">{r.store_name}</span>
                  <span className="text-zinc-500"> · {when(r.rated_at)} · <Link href={`/orders/${r.order_number}`} className="underline">{r.order_number}</Link></span></p>
                {r.note ? <p className="text-zinc-700">“{r.note}”</p> : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500">{t("Think a rating is unfair? You can message the store from the order page.", "Une note vous semble injuste? Vous pouvez écrire à la boutique depuis la page de la commande.")}</p>
      </section>
    </div>
  );
}

export default function PassportPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Passport /></Suspense>
    </main>
  );
}
