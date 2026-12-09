import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { stars } from "@/modules/reviews/schema";
import { myCustomerRatings, myPassport } from "@/modules/trust/track-record";
import { passportSummary } from "@/modules/trust/track-record-format";
import { localTitle } from "@/lib/page-title";
import { inputClass } from "@/components/form";
import { disputeRatingAction } from "./actions";

export const generateMetadata = localTitle("Your Trust Passport", "Votre passeport de confiance", { robots: { index: false } });

/** What stores see about the customer when they book, and each store's rating with its note. */
const NOTICES: Record<string, [string, string]> = {
  disputed: ["Thanks. Our team will look at this rating. You'll see the outcome here.", "Merci. Notre équipe examinera cette note. Vous verrez la décision ici."],
  reason_required: ["Tell us briefly why the rating is unfair.", "Expliquez brièvement pourquoi la note est injuste."],
  already_disputed: ["You've already asked us to look at this rating.", "Vous nous avez déjà demandé d'examiner cette note."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

async function Passport({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requireUser("/account/passport");
  const { notice } = await searchParams;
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

      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}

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
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 text-sm">
                <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium text-zinc-900">{r.store_name}</span>
                  <span className="text-zinc-500"> · {when(r.rated_at)} · <Link href={`/orders/${r.order_number}`} className="underline">{r.order_number}</Link></span></p>
                {r.note ? <p className="text-zinc-700">“{r.note}”</p> : null}
                {r.hidden ? (
                  <p className="rounded bg-zinc-100 p-2 text-zinc-700">{t("Removed by our team: stores no longer see it in your average.", "Retirée par notre équipe : les boutiques ne la voient plus dans votre moyenne.")}{r.hidden_reason ? ` (${r.hidden_reason})` : ""}</p>
                ) : r.disputed_at ? (
                  <p className="text-zinc-600">{t(`You asked us to look at this on ${when(r.disputed_at)}. It still counts until our team decides.`, `Vous nous avez demandé d'examiner cette note le ${when(r.disputed_at)}. Elle compte jusqu'à la décision de notre équipe.`)}</p>
                ) : (
                  <details>
                    <summary className="cursor-pointer text-zinc-600 underline">{t("This rating is unfair", "Cette note est injuste")}</summary>
                    <form action={disputeRatingAction} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="ratingId" value={r.id} />
                      <label className="flex flex-col gap-1">
                        <span className="text-zinc-700">{t("What happened? Our team reads this; the store doesn't.", "Que s'est-il passé? Notre équipe lit ce message; la boutique, non.")}</span>
                        <textarea name="reason" required maxLength={500} rows={3} className={inputClass} />
                      </label>
                      <div><button type="submit" className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium">{t("Ask our team to review it", "Demander à notre équipe de l'examiner")}</button></div>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500">{t(
          "Our team removes a rating only if it breaks the rules: abuse, private details, or not about the order. A low rating alone isn't removed.",
          "Notre équipe retire une note seulement si elle enfreint les règles : propos abusifs, renseignements personnels ou sans rapport avec la commande. Une note basse n'est pas retirée pour autant.")}</p>
      </section>
    </div>
  );
}

export default function PassportPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Passport searchParams={searchParams} /></Suspense>
    </main>
  );
}
