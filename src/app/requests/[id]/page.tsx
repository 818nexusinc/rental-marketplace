import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { ListingCard } from "@/components/listing-card";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listingCardsByCodes } from "@/modules/catalogue/browse";
import { REQUEST_ERRORS, modeForWants } from "@/modules/requests/schema";
import { getRequest, requestOffers } from "@/modules/requests/service";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { offerListingAction, offerStatusAction, requestStatusAction } from "../actions";
import { WantChips, whenNeeded } from "../request-bits";

export const metadata: Metadata = { title: "Looking for" };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string; lang?: string }> };

const NOTICES: Record<string, [string, string]> = {
  saved: ["Your request is up. We'll email you when someone answers with a listing.", "Votre demande est publiée. Nous vous écrirons quand quelqu'un répondra avec une annonce."],
  offered: ["Sent. The person who asked gets an email with your listing.", "Envoyé. La personne reçoit un courriel avec votre annonce."],
  status_found: ["Great! Marked as found.", "Super! Marquée comme trouvée."],
  status_closed: ["Request closed.", "Demande fermée."],
  status_renew: ["Open for another 30 days.", "Ouverte pour 30 jours de plus."],
  offer_declined: ["Answer declined. It won't be offered again.", "Réponse refusée. Elle ne sera plus proposée."],
  offer_withdrawn: ["Answer withdrawn.", "Réponse retirée."],
};

const STATUS: Record<string, [string, string]> = {
  found: ["Found", "Trouvé"], closed: ["Closed", "Fermée"], expired: ["Expired", "Expirée"], removed: ["Removed", "Retirée"],
};

async function RequestPage({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  const fr = (await requestLocale(sp.lang, user?.locale)) === "fr-CA";
  const locale = fr ? "fr-CA" : "en-CA";
  const t = (en: string, f: string) => (fr ? f : en);
  const r = await getRequest(id);
  if (!r) notFound();
  const offers = await requestOffers(id);
  const cards = await listingCardsByCodes(offers.map((o) => o.share_code));
  const byCode = new Map(cards.map((c) => [c.share_code, c]));
  const open = r.status === "open";
  const notice = sp.notice ? NOTICES[sp.notice] ?? REQUEST_ERRORS[sp.notice] : null;

  // Listings the visitor could offer: live ones from stores they own or manage.
  let mine: { id: string; title: string }[] = [];
  if (user && open && !r.is_mine) {
    const stores = (await listMyOrganizations(user.id)).filter((s) => canManageListings(s.role));
    if (stores.length) {
      const offered = new Set(offers.filter((o) => o.is_mine).map((o) => o.share_code));
      const { data } = await (await createSupabaseServerClient()).from("products").select("id, title, share_code")
        .in("organization_id", stores.map((s) => s.id)).eq("status", "published").order("updated_at", { ascending: false }).limit(200);
      mine = (data ?? []).filter((p) => !offered.has(p.share_code));
    }
  }
  const when = whenNeeded(r, fr);
  const listHref = `/post?request=${r.id}&mode=${modeForWants(r.wants)}`;

  return (
    <>
      <Link href="/requests" className="text-sm text-zinc-500 underline">{t("All requests", "Toutes les demandes")}</Link>
      {notice ? <p role="status" className="rounded-lg bg-fog p-3 text-sm">{notice[fr ? 1 : 0]}</p> : null}
      <article className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{r.title}</h1>
          <div className="flex items-center gap-2">
            {!open ? <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-600">{STATUS[r.status]?.[fr ? 1 : 0]}</span> : null}
            <WantChips wants={r.wants} fr={fr} />
          </div>
        </div>
        {r.details ? <p className="whitespace-pre-line text-zinc-700">{r.details}</p> : null}
        <dl className="grid gap-x-6 gap-y-1 text-sm text-zinc-600 sm:grid-cols-2">
          <div><dt className="inline font-medium text-ink">{t("Where", "Où")}: </dt><dd className="inline">{r.city} ({r.postal_prefix})</dd></div>
          {r.budget_cents != null ? <div><dt className="inline font-medium text-ink">Budget: </dt><dd className="inline">{formatCad(r.budget_cents, locale)}</dd></div> : null}
          {when ? <div><dt className="inline font-medium text-ink">{t("When", "Quand")}: </dt><dd className="inline">{when}</dd></div> : null}
          {r.category_en ? <div><dt className="inline font-medium text-ink">{t("Category", "Catégorie")}: </dt><dd className="inline">{fr ? r.category_fr : r.category_en}</dd></div> : null}
          <div><dt className="inline font-medium text-ink">{t("Asked by", "Demandé par")}: </dt><dd className="inline">{r.asker ?? "—"} · {new Date(r.created_at).toLocaleDateString(locale, { month: "short", day: "numeric" })}</dd></div>
        </dl>
        {r.is_mine ? (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {open ? <Link href={`/requests/new?id=${r.id}`} className="press rounded-lg border border-line px-3 py-2 text-sm font-semibold">{t("Edit", "Modifier")}</Link> : null}
            <form action={requestStatusAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={r.id} />
              {open ? <button name="action" value="found" className={buttonClass}>{t("I found it", "Je l'ai trouvé")}</button> : null}
              {open ? <button name="action" value="closed" className="press rounded-lg border border-line px-3 py-2 text-sm font-semibold">{t("Close request", "Fermer la demande")}</button> : null}
              {r.status === "expired" || r.status === "closed" ? <button name="action" value="renew" className={buttonClass}>{t("Open again for 30 days", "Rouvrir pour 30 jours")}</button> : null}
            </form>
          </div>
        ) : null}
      </article>

      {!r.is_mine && open ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-fog p-5">
          <h2 className="text-xl font-semibold">{t("Have one?", "Vous en avez un?")}</h2>
          {!user ? (
            <p className="text-sm"><Link href={`/sign-in?next=/requests/${r.id}`} className="font-semibold text-rent underline">{t("Sign in", "Connectez-vous")}</Link>{t(" to answer with a listing.", " pour répondre avec une annonce.")}</p>
          ) : (
            <>
              <p className="text-sm text-zinc-600">{t("Post it in about a minute. It goes live for everyone and we send it straight to this person.",
                "Publiez-le en une minute environ. L'annonce est visible par tous et nous l'envoyons directement à cette personne.")}</p>
              <Link href={listHref} className={`${buttonClass} w-fit`}>{t("List it now", "L'afficher maintenant")}</Link>
              {mine.length ? (
                <form action={offerListingAction} className="flex flex-col gap-2 border-t border-line pt-3">
                  <input type="hidden" name="request" value={r.id} />
                  <label className="flex flex-col gap-1 text-sm font-medium">{t("Or offer one of your listings", "Ou proposez une de vos annonces")}
                    <select name="product" required className={inputClass}>{mine.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">{t("Short note (optional)", "Courte note (facultatif)")}
                    <input name="note" maxLength={300} placeholder={t("e.g. Available that weekend", "p. ex. Disponible cette fin de semaine")} className={inputClass} />
                  </label>
                  <button className="press w-fit rounded-lg border border-ink px-4 py-2 font-semibold">{t("Send my listing", "Envoyer mon annonce")}</button>
                </form>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{t("Answers", "Réponses")} ({offers.filter((o) => o.status === "offered").length})</h2>
        {offers.length === 0 ? (
          <p className="text-zinc-600">{r.is_mine ? t("No answers yet. We'll email you when someone offers a listing.", "Aucune réponse pour l'instant. Nous vous écrirons dès qu'une annonce sera proposée.")
            : t("No one has answered yet.", "Personne n'a encore répondu.")}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {offers.map((o) => {
              const card = byCode.get(o.share_code);
              if (!card) return null;
              return (
                <div key={o.offer_id} className={`flex flex-col gap-2 ${o.status !== "offered" ? "opacity-60" : ""}`}>
                  <ListingCard listing={card} locale={locale} />
                  {o.note ? <p className="rounded-lg bg-fog p-2 text-sm">“{o.note}”</p> : null}
                  {o.status !== "offered" ? <p className="text-xs text-zinc-500">{o.status === "declined" ? t("Declined", "Refusée") : t("Withdrawn", "Retirée")}</p> : null}
                  {o.status === "offered" && (r.is_mine || o.is_mine) ? (
                    <form action={offerStatusAction}>
                      <input type="hidden" name="request" value={r.id} /><input type="hidden" name="offer" value={o.offer_id} />
                      <button name="status" value={r.is_mine ? "declined" : "withdrawn"} className="text-sm text-zinc-600 underline">
                        {r.is_mine ? t("Not what I need", "Pas ce qu'il me faut") : t("Withdraw my answer", "Retirer ma réponse")}
                      </button>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        {r.is_mine && offers.some((o) => o.status === "offered") ? (
          <p className="text-sm text-zinc-600">{t("Open a listing to book or buy it. Payment and messages stay in the app.", "Ouvrez une annonce pour réserver ou acheter. Le paiement et les messages restent dans l'application.")}</p>
        ) : null}
      </section>
    </>
  );
}

export default function Page(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-28 pt-8 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><RequestPage {...props} /></Suspense>
    </main>
  );
}
