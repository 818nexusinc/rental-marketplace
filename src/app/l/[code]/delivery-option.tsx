import { deliveryTerms } from "@/modules/booking/delivery";
import { formatCad, type Locale } from "@/modules/sharing/format";
import { DeliveryChoice } from "./delivery-choice";

/** Shows the pick-up / delivery choice when the listing's store delivers; nothing otherwise. */
export async function DeliveryOption({ shareCode, locale, kind }: { shareCode: string; locale: Locale; kind: "rental" | "sale" }) {
  const terms = await deliveryTerms(shareCode);
  if (!terms) return null;
  const fr = locale === "fr-CA";
  const money = (c: number) => formatCad(c, locale);
  const fee = terms.feeCents === 0 && !terms.perKmCents
    ? (fr ? "Livraison gratuite" : "Free delivery")
    : terms.perKmCents
      ? (fr ? `Livraison : ${money(terms.feeCents)} + ${money(terms.perKmCents)}/km` : `Delivery: ${money(terms.feeCents)} + ${money(terms.perKmCents)}/km`)
      : (fr ? `Livraison : ${money(terms.feeCents)}` : `Delivery: ${money(terms.feeCents)}`);
  const towns = [terms.storeCity, ...terms.cities.filter((c) => c.toLowerCase() !== terms.storeCity.toLowerCase())].join(", ");
  const area = terms.radiusKm
    ? (fr ? `Jusqu'à ${terms.radiusKm} km de la boutique (${towns}).` : `Up to ${terms.radiusKm} km from the store (${towns}).`)
    : (fr ? `À : ${towns}.` : `To: ${towns}.`);
  const back = kind === "rental" ? (fr ? " La boutique livre et reprend l'article." : " The store drops it off and collects it.") : "";
  return (
    <DeliveryChoice fr={fr} feeText={fee} areaText={area + back}
      pickupText={fr ? `Je passe le prendre (gratuit, à ${terms.storeCity})` : `I'll pick it up (free, in ${terms.storeCity})`} />
  );
}
