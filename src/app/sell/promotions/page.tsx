import Link from "next/link";
import { FormSteps } from "@/components/form-steps";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listMyListings } from "@/modules/listings/service";
import { formatCad } from "@/modules/sharing/format";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { featureAction, promoAction } from "./actions";

export const generateMetadata = localTitle("Promotions", "Promotions");
type SP = Promise<{ store?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved.", "Enregistré."], requested: ["Request sent. Our team reviews featured spots.", "Demande envoyée. Notre équipe examine les places en vedette."],
  code_taken: ["You already have that code.", "Vous avez déjà ce code."], invalid: ["Check the values (code: 3–20 letters/numbers; up to 50% off).", "Vérifiez les valeurs (code : 3 à 20 lettres/chiffres; jusqu'à 50 %)."],
  not_allowed: ["Only the owner or a manager can do this.", "Seuls le propriétaire ou un gestionnaire peuvent faire cela."], failed: ["That didn't work.", "Cela n'a pas fonctionné."],
};
type Promo = { id: string; code: string; percent: number | null; amount_cents: number | null; applies_to: string; min_subtotal_cents: number; ends_on: string | null; max_uses: number | null; is_active: boolean; promo_redemptions: { count: number }[] };
type Featured = { id: string; status: string; starts_on: string; ends_on: string; clicks: number; impressions: number; cpc_cents: number; staff_note: string | null; products: { title: string } };

async function Promotions({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/promotions");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const can = canManageListings(store.role);
  const db = await createSupabaseServerClient();
  const [promos, featured, listings] = await Promise.all([
    db.from("store_promo_codes").select("id, code, percent, amount_cents, applies_to, min_subtotal_cents, ends_on, max_uses, is_active, promo_redemptions(count)").eq("organization_id", store.id).order("created_at", { ascending: false }).then((r) => (r.data ?? []) as unknown as Promo[]),
    db.from("featured_listings").select("id, status, starts_on, ends_on, clicks, impressions, cpc_cents, staff_note, products(title)").eq("organization_id", store.id).order("created_at", { ascending: false }).limit(30).then((r) => (r.data ?? []) as unknown as Featured[]),
    listMyListings(store.id),
  ]);
  const money = (c: number) => formatCad(c, user.locale);
  const card = "flex flex-col gap-3 rounded-xl border border-line p-4 text-sm";
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Promotions", "Promotions")}</h1>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}

      <section className={card}>
        <h2 className="text-lg font-semibold">{t("Promo codes", "Codes promo")}</h2>
        <p className="text-zinc-600">{t("Discounts you give (they come out of your share). Customers type the code when booking, buying or in the cart.", "Rabais que vous offrez (ils sont déduits de votre part). Les clients tapent le code en réservant, en achetant ou dans le panier.")}</p>
        {promos.length ? (
          <ul className="flex flex-col divide-y divide-line">{promos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><strong className="font-mono">{p.code}</strong> · {p.percent ? `${p.percent}%` : money(p.amount_cents ?? 0)} {t("off", "de rabais")} · {p.applies_to === "both" ? t("rentals and purchases", "locations et achats") : p.applies_to === "rent" ? t("rentals", "locations") : t("purchases", "achats")}
                {p.min_subtotal_cents ? ` · ${t("min", "min")} ${money(p.min_subtotal_cents)}` : ""}{p.ends_on ? ` · ${t("until", "jusqu'au")} ${p.ends_on}` : ""} · {t(`used ${p.promo_redemptions?.[0]?.count ?? 0}`, `utilisé ${p.promo_redemptions?.[0]?.count ?? 0}`)}{p.max_uses ? `/${p.max_uses}` : ""}</span>
              {can ? <form action={promoAction}><input type="hidden" name="organizationId" value={store.id} /><input type="hidden" name="id" value={p.id} />
                <button type="submit" name="active" value={p.is_active ? "0" : "1"} className="underline">{p.is_active ? t("Turn off", "Désactiver") : t("Turn on", "Activer")}</button></form> : null}
            </li>))}</ul>
        ) : null}
        {can ? (
          <form action={promoAction} className="mt-2">
            <input type="hidden" name="organizationId" value={store.id} />
            <FormSteps fr={fr} accent="ink" saveKey={`promo:${store.id}`}
              steps={[
                { title: t("Code and discount", "Code et rabais"), hint: t("What customers type at checkout, and what it takes off.", "Ce que les clients tapent au paiement, et le rabais accordé.") },
                { title: t("When it works", "Quand il s'applique"), hint: t("Leave these empty to have no limits.", "Laissez vide pour aucune limite.") },
                { title: t("How often", "Combien de fois"), hint: t("Stop the code after a number of uses, or once per customer.", "Arrêtez le code après un nombre d'utilisations, ou une fois par client.") },
              ]}
              submit={<button type="submit" className={buttonClass}>{t("Create code", "Créer le code")}</button>}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 font-medium">{t("Code", "Code")}
                  <input name="code" required pattern="[A-Za-z0-9]{3,20}" maxLength={20} placeholder="SUMMER10" className={`${inputClass} uppercase`} />
                  <span className="text-xs font-normal text-zinc-500">{t("3 to 20 letters or numbers.", "3 à 20 lettres ou chiffres.")}</span>
                </label>
                <div className="flex flex-col gap-1 font-medium">{t("Discount", "Rabais")}
                  <div className="flex gap-2">
                    <input name="value" type="number" step="0.01" min="0.01" required placeholder="10" className={inputClass} aria-label={t("Amount", "Montant")} />
                    <select name="kind" className={`${inputClass} w-28`} aria-label={t("Type", "Type")}><option value="percent">%</option><option value="amount">$</option></select>
                  </div>
                </div>
                <label className="flex flex-col gap-1 font-medium sm:col-span-2 sm:max-w-sm">{t("Works on", "S'applique aux")}
                  <select name="applies" className={inputClass}><option value="both">{t("Rentals and purchases", "Locations et achats")}</option><option value="rent">{t("Rentals", "Locations")}</option><option value="sale">{t("Purchases", "Achats")}</option></select>
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1 font-medium">{t("Minimum order (optional)", "Commande minimale (facultatif)")}
                  <input name="min" type="number" min="0" step="1" placeholder="$" className={inputClass} />
                </label>
                <label className="flex flex-col gap-1 font-medium">{t("From (optional)", "Du (facultatif)")}<input name="starts" type="date" className={inputClass} /></label>
                <label className="flex flex-col gap-1 font-medium">{t("Until (optional)", "Au (facultatif)")}<input name="ends" type="date" className={inputClass} /></label>
              </div>
              <div className="flex flex-col gap-4">
                <label className="flex flex-col gap-1 font-medium sm:max-w-xs">{t("Stop after this many uses (optional)", "Arrêter après ce nombre d'utilisations (facultatif)")}
                  <input name="maxUses" type="number" min="1" className={inputClass} />
                </label>
                <label className="flex items-center gap-2"><input type="checkbox" name="once" defaultChecked className="size-4" />{t("Once per customer", "Une fois par client")}</label>
              </div>
            </FormSteps>
          </form>
        ) : null}
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">{t("Featured spots", "Places en vedette")}</h2>
        <p className="text-zinc-600">{t("Ask to show a listing in the featured row on the home page. Featured spots are free for now: clicks are counted, and nothing is charged.", "Demandez à afficher une annonce dans la rangée en vedette de l'accueil. C'est gratuit pour l'instant : les clics sont comptés et rien n'est facturé.")}</p>
        {featured.length ? (
          <ul className="flex flex-col divide-y divide-line">{featured.map((f) => (
            <li key={f.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span><strong>{f.products?.title}</strong> · {f.starts_on} → {f.ends_on} · {f.status}{f.staff_note ? ` · ${f.staff_note}` : ""}</span>
              <span className="tabular-nums text-zinc-600">{t(`${f.impressions} views · ${f.clicks} clicks`, `${f.impressions} vues · ${f.clicks} clics`)}</span>
            </li>))}</ul>
        ) : null}
        {can ? (
          <form action={featureAction} className="grid gap-2 sm:grid-cols-4">
            <input type="hidden" name="organizationId" value={store.id} />
            <select name="product" required className={`${inputClass} sm:col-span-2`}>{listings.filter((l) => l.status === "published").map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
            <input name="starts" type="date" required className={inputClass} aria-label={t("From", "Du")} />
            <input name="ends" type="date" required className={inputClass} aria-label={t("Until", "Au")} />
            <button type="submit" className={`${buttonClass} w-fit`}>{t("Ask to feature", "Demander")}</button>
          </form>
        ) : null}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-6 py-10"><Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Promotions searchParams={searchParams} /></Suspense></main>;
}
