import Link from "next/link";
import { Suspense } from "react";
import { inputClass, buttonClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { myCart } from "@/modules/booking/cart";
import { formatCad } from "@/modules/sharing/format";
import { checkoutAction, removeAction } from "./actions";
import { getListingAgreement } from "@/modules/booking/rental-extras";

export const generateMetadata = localTitle("Cart", "Panier");

type SP = Promise<{ notice?: string; item?: string }>;

const NOTICES: Record<string, [string, string]> = {
  cancelled: ["Checkout cancelled. Nothing was charged and your items are still here.", "Paiement annulé. Rien n'a été facturé et vos articles sont toujours ici."],
  cart_empty: ["Your cart is empty.", "Votre panier est vide."],
  payments_off: ["Online checkout isn't open yet.", "Le paiement en ligne n'est pas encore ouvert."],
  email_unconfirmed: ["Confirm your email first, using the link we sent you.", "Confirmez d'abord votre courriel avec le lien envoyé."],
  insufficient_inventory: ["isn't available any more for those dates or in that quantity. Remove it or change it on its page.", "n'est plus disponible à ces dates ou en cette quantité. Retirez-le ou modifiez-le sur sa page."],
  listing_unavailable: ["isn't available any more. Remove it to continue.", "n'est plus disponible. Retirez-le pour continuer."],
  under_review: ["needs our team to check the order first. Remove it to pay for the rest, or try later.", "doit d'abord être vérifié par notre équipe. Retirez-le pour payer le reste, ou réessayez plus tard."],
  vendor_not_payable: ["comes from a store that can't take online payments yet. Remove it to continue.", "vient d'une boutique qui n'accepte pas encore les paiements en ligne. Retirez-le pour continuer."],
  request_only: ["needs the store's approval first. Book it from its page.", "demande d'abord l'accord de la boutique. Réservez-le depuis sa page."],
  agreement_required: ["has rental terms to sign. Tick the box and type your name.", "a des conditions de location à signer. Cochez la case et tapez votre nom."],
  agreement_changed: ["has new rental terms. Read them and sign again.", "a de nouvelles conditions de location. Relisez-les et signez de nouveau."],
  closed_day: ["can't be picked up or returned on those days (the store is closed). Change its dates on its page.", "ne peut pas être pris ou rapporté ces jours-là (boutique fermée). Changez ses dates sur sa page."],
  failed: ["Something went wrong. Nothing was charged; please try again.", "Un problème est survenu. Rien n'a été facturé; réessayez."],
};

async function Cart({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/cart");
  const { notice, item } = await searchParams;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const lines = await myCart();
  const money = (c: number) => formatCad(c, user.locale);
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  const stores = new Set(lines.map((l) => l.store_name)).size;
  // Stores whose rental terms must be signed (one per store, from its rental lines).
  const agreements = [...new Map((await Promise.all([...new Set(lines.filter((l) => l.offer_type === "rent").map((l) => l.share_code))]
    .map((code) => getListingAgreement(code)))).filter((a) => a !== null).map((a) => [a!.organization_id, a!])).values()];
  const message = notice ? NOTICES[notice] ?? NOTICES.failed : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your cart", "Votre panier")}</h1>
      {message ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{item ? <span className="font-medium">“{item}” </span> : null}{fr ? message[1] : message[0]}</p> : null}
      {lines.length === 0 ? (
        <p className="text-zinc-600">{t("Nothing here yet. Use “Add to cart” on an item to pay for several things, from any stores, at once.",
          "Rien ici pour l'instant. Utilisez « Ajouter au panier » pour payer plusieurs articles, de n'importe quelles boutiques, en une fois.")} <Link href="/browse" className="underline">{t("Browse", "Parcourir")}</Link></p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,400px)] lg:items-start">
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
            {lines.map((l) => (
              <li key={l.item_id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="flex flex-col">
                  <Link href={`/l/${l.share_code}`} className="font-medium underline">{l.title}</Link>
                  <span className="text-zinc-600">{l.store_name} · {l.offer_type === "rent"
                    ? `${t("Rent", "Location")} ${day(l.rental_start!)} – ${day(l.rental_end!)}${l.unit_price_cents != null ? ` · ${money(l.unit_price_cents)}${t("/day", "/jour")}` : ""}`
                    : `${t("Buy", "Achat")} × ${l.quantity}${l.unit_price_cents != null ? ` · ${money(l.unit_price_cents * l.quantity)}` : ""}`}</span>
                  {!l.available ? <span className="text-danger">{t("No longer available", "Plus disponible")}</span> : null}
                </div>
                <form action={removeAction}>
                  <input type="hidden" name="itemId" value={l.item_id} />
            <button type="submit" className="rounded-lg px-3 py-1.5 font-medium text-danger hover:bg-danger-soft">{t("Remove", "Retirer")}</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={checkoutAction} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 lg:sticky lg:top-6">
            <h2 className="text-lg font-semibold">{t("Check out", "Paiement")}</h2>
            <label className="flex flex-col gap-1 text-sm font-medium">{t("Promo code (optional)", "Code promo (facultatif)")}
              <input name="promo" maxLength={20} className={`${inputClass} uppercase`} />
              <span className="font-normal text-zinc-500">{t("Applies to items from the store that issued it.", "S'applique aux articles de la boutique qui l'a émis.")}</span>
            </label>
            {agreements.length ? (
              <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
                {agreements.map((a) => (
                  <details key={a.id}>
                    <summary className="cursor-pointer font-semibold">{fr ? `Conditions de location de ${a.store_name}` : `${a.store_name}'s rental terms`} (v{a.version})</summary>
                    <div className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg bg-fog p-3 text-zinc-700">{a.body}</div>
                  </details>
                ))}
                <label className="flex items-start gap-2"><input type="checkbox" name="agree" required className="mt-1" />
                  <span>{t("I've read and agree to these stores' rental terms.", "J'ai lu et j'accepte les conditions de location de ces boutiques.")}</span></label>
                <label className="flex flex-col gap-1">{t("Your full name (signature)", "Votre nom complet (signature)")}
                  <input name="signedName" required minLength={2} maxLength={120} autoComplete="name" className={inputClass} /></label>
              </div>
            ) : null}
            <button type="submit" className={`${buttonClass} w-full`}>{t(`Check out (${lines.length} item${lines.length > 1 ? "s" : ""})`, `Payer (${lines.length} article${lines.length > 1 ? "s" : ""})`)}</button>
            <p className="text-sm text-zinc-600">{t(
              `One payment with Stripe. Each item becomes its own order with its store${stores > 1 ? ` (${stores} stores)` : ""}, with its own pick-up, cancellation rules and deposit. Prices, dates and stock are checked again now; HST is added at checkout. Pick-up only: for delivery, book the item from its page.`,
              `Un seul paiement avec Stripe. Chaque article devient sa propre commande avec sa boutique${stores > 1 ? ` (${stores} boutiques)` : ""}, avec sa cueillette, ses règles d'annulation et son dépôt. Les prix, dates et stocks sont revérifiés maintenant; la TVH est ajoutée au paiement. Cueillette seulement : pour la livraison, réservez depuis la page de l'article.`)}</p>
          </form>
        </div>
      )}
    </div>
  );
}

export default function CartPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Cart searchParams={searchParams} /></Suspense>
    </main>
  );
}
