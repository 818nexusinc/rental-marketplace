import { io } from "next/cache";
import { buttonClass, inputClass } from "@/components/form";
import { getReturnPolicy, getSaleStock } from "@/modules/booking/availability";
import { MAX_SALE_QUANTITY } from "@/modules/booking/checkout";
import { modeFromEnv } from "@/modules/integrations/registry";
import { taxEnabled } from "@/modules/payments/tax";
import { DeliveryOption } from "./delivery-option";
import { formatCad, type Locale } from "@/modules/sharing/format";
import { getListingPricing } from "@/modules/pricing/extras";
import type { PublicListing } from "@/modules/sharing/queries";
import { addToCartAction, buyNow } from "./actions";

const BUY_ERRORS: Record<string, { en: string; fr: string }> = {
  cart_full: { en: "Your cart is full (10 items). Check out or remove something first.", fr: "Votre panier est plein (10 articles). Payez ou retirez un article d'abord." },
  email_unconfirmed: { en: "Confirm your email first, using the link we sent you.", fr: "Confirmez d'abord votre courriel avec le lien envoyé." },
  insufficient_inventory: { en: "Not enough left in stock. Try a smaller quantity.", fr: "Pas assez en stock. Essayez une quantité plus petite." },
  promo_invalid: { en: "That promo code doesn't apply here (wrong store, expired, already used or below its minimum).", fr: "Ce code promo ne s'applique pas ici (autre boutique, expiré, déjà utilisé ou sous le minimum)." },
  invalid_quantity: { en: "Choose a quantity from the list.", fr: "Choisissez une quantité dans la liste." },
  price_changed: { en: "The price just changed. Check it and try again.", fr: "Le prix vient de changer. Vérifiez-le et réessayez." },
  vendor_not_payable: { en: "This store can't take online orders yet.", fr: "Cette boutique n'accepte pas encore les commandes en ligne." },
  own_listing: { en: "This is your own item.", fr: "C'est votre propre article." },
  listing_unavailable: { en: "This item isn't for sale right now.", fr: "Cet article n'est pas en vente pour le moment." },
  payments_off: { en: "Online checkout isn't open yet.", fr: "Le paiement en ligne n'est pas encore ouvert." },
  cancelled: { en: "Checkout cancelled. The item was released.", fr: "Paiement annulé. L'article a été libéré." },
  verification_required: { en: "Verify your account to buy this item.", fr: "Vérifiez votre compte pour acheter cet article." },
  id_required: { en: "This item needs a photo ID check.", fr: "Cet article demande une vérification de pièce d'identité." },
  under_review: { en: "Our team needs to check this order first, usually within a day. Nothing has been charged; please try again later.", fr: "Notre équipe doit d'abord vérifier cette commande, généralement en moins d'un jour. Rien n'a été facturé; réessayez plus tard." },
  no_delivery: { en: "This store doesn't deliver. Choose pick-up.", fr: "Cette boutique ne livre pas. Choisissez la prise en charge." },
  outside_delivery_area: { en: "That address is outside the store's delivery area. Choose pick-up or another address.", fr: "Cette adresse est hors de la zone de livraison. Choisissez la prise en charge ou une autre adresse." },
  invalid_address: { en: "Check the delivery address: street, town and postal code (like E1C 4B5).", fr: "Vérifiez l'adresse de livraison : rue, ville et code postal (ex. E1C 4B5)." },
  failed: { en: "Something went wrong starting checkout. Please try again.", fr: "Un problème est survenu. Veuillez réessayer." },
};

/** "Buy now" for pick-up: quantity, price and the button that opens Stripe Checkout. */
export async function BuyBox({ listing, locale, lang, buyError }: {
  listing: PublicListing; locale: Locale; lang: string | null; buyError?: string;
}) {
  const fr = locale === "fr-CA";
  await io(); // stock is per request, never part of the cached shell
  const price = listing.sale_price_cents ?? 0;
  const [stock, returns, pricing] = await Promise.all([getSaleStock(listing.share_code), getReturnPolicy(listing.share_code), getListingPricing(listing.share_code)]);
  const max = Math.min(stock ?? 0, MAX_SALE_QUANTITY);
  const paymentsMode = modeFromEnv(process.env.STRIPE_CONNECT_MODE);
  const sandbox = paymentsMode === "sandbox";
  const taxOn = taxEnabled();
  const money = (c: number) => formatCad(c, locale);

  return (
    <section aria-labelledby="buy" className="theme-buy flex flex-col gap-3 rounded-2xl border border-line border-t-4 border-t-accent bg-white p-5 shadow-card">
      <h2 id="buy" className="text-xl font-semibold text-ink">{fr ? "Acheter" : "Buy"}</h2>
      <p className="text-sm text-zinc-700">
        {fr ? `${money(price)} chacun.` : `${money(price)} each.`}
      </p>
      {pricing.bulkDiscounts.length ? (
        <p className="text-sm font-medium text-kelp">{pricing.bulkDiscounts.map((t) => fr ? `${t.minQty} et plus : -${t.percent} %` : `Buy ${t.minQty}+: ${t.percent}% off`).join(" · ")}</p>
      ) : null}

      {buyError ? (
        <p role="alert" className="text-sm text-red-700">{(BUY_ERRORS[buyError] ?? BUY_ERRORS.failed)[fr ? "fr" : "en"]}</p>
      ) : null}

      {paymentsMode === "disabled" || stock == null ? (
        <p className="text-sm text-zinc-600">{fr ? "L'achat en ligne arrive bientôt." : "Online checkout opens soon."}</p>
      ) : max < 1 ? (
        <p className="text-sm font-medium text-red-700">{fr ? "Épuisé pour le moment." : "Sold out for now."}</p>
      ) : (
        <form action={buyNow} className="flex flex-col gap-2">
          <input type="hidden" name="code" value={listing.share_code} />
          {lang ? <input type="hidden" name="lang" value={lang} /> : null}
          {max > 1 ? (
            <div className="flex items-center gap-3">
              <label htmlFor="quantity" className="text-sm font-semibold text-ink">{fr ? "Quantité" : "Quantity"}</label>
              <select id="quantity" name="quantity" defaultValue="1" className={`${inputClass} w-24`}>
                {Array.from({ length: max }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
              </select>
            </div>
          ) : <input type="hidden" name="quantity" value="1" />}
          <DeliveryOption shareCode={listing.share_code} locale={locale} kind="sale" />
          <label className="flex items-center gap-2 text-sm"><span className="shrink-0 text-zinc-600">{fr ? "Code promo" : "Promo code"}</span>
            <input name="promo" maxLength={20} autoCapitalize="characters" className={`${inputClass} h-10 w-40 uppercase`} /></label>
          <button type="submit" className={buttonClass}>
            {fr ? `Acheter${taxOn ? " (+ TVH)" : ""}` : `Buy now${taxOn ? " (+ HST)" : ""}`}
          </button>
          <button type="submit" formAction={addToCartAction} name="kind" value="sale" className="min-h-11 rounded-lg border border-line-strong px-4 font-semibold text-ink hover:border-ink">
            {fr ? "Ajouter au panier" : "Add to cart"}
          </button>
          <p className="text-sm text-zinc-600">
            {fr
              ? "Paiement sécurisé par Stripe. L'article est réservé pour vous pendant 30 minutes, puis jusqu'à la prise en charge une fois payé."
              : "Secure payment by Stripe. The item is held for you for 30 minutes, then until pick-up once paid."}
            {taxOn ? (fr ? " TVH ajoutée au paiement." : " HST is added at checkout.") : null}
            {sandbox ? (fr ? " Mode test : utilisez la carte 4242 4242 4242 4242." : " Test mode: use card 4242 4242 4242 4242.") : null}
          </p>
          {returns ? (
            <p className="text-sm text-zinc-700">
              {returns.days > 0
                ? (fr ? `Retours acceptés dans les ${returns.days} jours.` : `Returns accepted within ${returns.days} days.`)
                : (fr ? "Cette boutique n'accepte pas les retours." : "This store doesn't take returns.")}
              {returns.days > 0 && returns.note ? ` ${returns.note}` : null}
            </p>
          ) : null}
        </form>
      )}
    </section>
  );
}
