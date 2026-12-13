import { getStorePolicies } from "@/modules/sharing/queries";

/** The store's pick-up, delivery and returns terms, in plain words. */
export async function StorePoliciesSection({ handle, fr }: { handle: string; fr: boolean }) {
  const p = await getStorePolicies(handle);
  if (!p) return null;
  const t = (en: string, f: string) => (fr ? f : en);
  const delivery = !p.offers_delivery ? t("Pick-up only.", "Cueillette seulement.")
    : p.delivery_radius_km ? t(`Delivers within about ${p.delivery_radius_km} km.`, `Livre dans un rayon d'environ ${p.delivery_radius_km} km.`)
    : p.delivery_cities.length ? t(`Delivers to ${p.delivery_cities.join(", ")}.`, `Livre à ${p.delivery_cities.join(", ")}.`)
    : t("Delivers locally.", "Livre localement.");
  return (
    <section aria-labelledby="policies" className="flex flex-col gap-3">
      <h2 id="policies" className="text-2xl font-semibold text-ink">{t("How this store works", "Fonctionnement de la boutique")}</h2>
      <dl className="grid gap-4 rounded-2xl border border-line bg-white p-5 text-sm sm:grid-cols-3">
        <div><dt className="font-semibold">{t("Pick-up", "Cueillette")}</dt><dd className="text-zinc-700">{p.pickup_city ? t(`In ${p.pickup_city}. The exact address comes with your order.`, `À ${p.pickup_city}. L'adresse exacte vient avec votre commande.`) : "—"}</dd></div>
        <div><dt className="font-semibold">{t("Delivery", "Livraison")}</dt><dd className="text-zinc-700">{delivery}</dd></div>
        <div><dt className="font-semibold">{t("Returns on purchases", "Retours sur les achats")}</dt><dd className="text-zinc-700">{p.return_days > 0
          ? t(`Within ${p.return_days} days.`, `Dans les ${p.return_days} jours.`) + (p.return_note ? ` ${p.return_note}` : "")
          : t("No returns.", "Aucun retour.")}</dd></div>
      </dl>
    </section>
  );
}
