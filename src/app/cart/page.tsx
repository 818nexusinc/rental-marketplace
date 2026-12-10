import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { myCart } from "@/modules/booking/cart";
import { formatCad } from "@/modules/sharing/format";
import { checkoutAction, removeAction } from "./actions";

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
  const message = notice ? NOTICES[notice] ?? NOTICES.failed : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your cart", "Votre panier")}</h1>
      {message ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{item ? <span className="font-medium">“{item}” </span> : null}{fr ? message[1] : message[0]}</p> : null}
      {lines.length === 0 ? (
        <p className="text-zinc-600">{t("Nothing here yet. Use “Add to cart” on an item to pay for several things, from any stores, at once.",
          "Rien ici pour l'instant. Utilisez « Ajouter au panier » pour payer plusieurs articles, de n'importe quelles boutiques, en une fois.")} <Link href="/browse" className="underline">{t("Browse", "Parcourir")}</Link></p>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line">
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
          <form action={checkoutAction} className="flex flex-col gap-2">
            <button type="submit" className={`${buttonClass} self-start`}>{t(`Check out (${lines.length} item${lines.length > 1 ? "s" : ""})`, `Payer (${lines.length} article${lines.length > 1 ? "s" : ""})`)}</button>
            <p className="text-sm text-zinc-600">{t(
              `One payment with Stripe. Each item becomes its own order with its store${stores > 1 ? ` (${stores} stores)` : ""}, with its own pick-up, cancellation rules and deposit. Prices, dates and stock are checked again now; HST is added at checkout. Pick-up only: for delivery, book the item from its page.`,
              `Un seul paiement avec Stripe. Chaque article devient sa propre commande avec sa boutique${stores > 1 ? ` (${stores} boutiques)` : ""}, avec sa cueillette, ses règles d'annulation et son dépôt. Les prix, dates et stocks sont revérifiés maintenant; la TVH est ajoutée au paiement. Cueillette seulement : pour la livraison, réservez depuis la page de l'article.`)}</p>
          </form>
        </>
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
