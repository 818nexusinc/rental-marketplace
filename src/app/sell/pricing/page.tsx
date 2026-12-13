import Link from "next/link";
import { FormSteps } from "@/components/form-steps";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listCategories } from "@/modules/listings/service";
import { getStorePricing } from "@/modules/pricing/store-pricing";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { closedDateAction, priceRuleAction, saveStorePricingAction } from "./actions";

export const generateMetadata = localTitle("Pricing and schedule", "Prix et horaire");

type SP = Promise<{ store?: string; notice?: string }>;

const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved. New bookings and purchases use these settings.", "Enregistré. Les nouvelles réservations et achats utilisent ces réglages."],
  dates_saved: ["Closed days updated.", "Jours de fermeture mis à jour."],
  rule_saved: ["Seasonal price saved.", "Prix saisonnier enregistré."],
  rule_deleted: ["Seasonal price removed.", "Prix saisonnier retiré."],
  invalid: ["Check the values: discounts 1–50%, seasonal changes −50% to +100%, valid dates.", "Vérifiez les valeurs : rabais de 1 à 50 %, variations saisonnières de −50 % à +100 %, dates valides."],
  date_in_past: ["That day has already passed.", "Ce jour est déjà passé."],
  not_allowed: ["Only the owner or a manager can change pricing.", "Seuls le propriétaire ou un gestionnaire peuvent modifier les prix."],
  contact_blocked: ["Not saved: remove phone numbers, emails, links and payment outside the app.", "Non enregistré : retirez les numéros, courriels, liens et paiements hors de l'application."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};
const WEEKDAYS: [number, string, string][] = [[1, "Mon", "lun"], [2, "Tue", "mar"], [3, "Wed", "mer"], [4, "Thu", "jeu"], [5, "Fri", "ven"], [6, "Sat", "sam"], [7, "Sun", "dim"]];

async function Pricing({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/pricing");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const can = canManageListings(store.role);
  const [p, categories] = await Promise.all([getStorePricing(store.id), listCategories()]);
  const catName = new Map(categories.map((c) => [c.slug, fr ? c.name_fr : c.name_en]));
  const bulkRows = [...p.bulkDiscounts, ...Array(3).fill(null)].slice(0, 3) as ({ minQty: number; percent: number } | null)[];
  const card = "flex flex-col gap-3 rounded-xl border border-line p-4 text-sm";

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Pricing and schedule", "Prix et horaire")}</h1>
        <p className="max-w-3xl text-zinc-700">{t("Rules for all your listings: days you're closed, seasonal prices, bulk discounts and your cancellation cutoff. Monthly prices, longer-rental discounts, cleaning time and late fees are set on each listing.", "Règles pour toutes vos annonces : jours de fermeture, prix saisonniers, rabais de quantité et délai d'annulation. Les prix au mois, rabais de longue durée, délais d'entretien et frais de retard se règlent dans chaque annonce.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}

      <form action={saveStorePricingAction}>
        <input type="hidden" name="organizationId" value={store.id} />
        <FormSteps fr={fr} accent="ink" saveKey={`store-pricing:${store.id}`}
          steps={[
            { title: t("Closed days", "Jours de fermeture"), hint: t("Customers can't pick up or return on closed days.", "Les clients ne peuvent pas prendre ou rapporter un article les jours de fermeture.") },
            { title: t("Cancellations", "Annulations"), hint: t("How early a renter must cancel to get everything back.", "Combien de temps à l'avance un locataire doit annuler pour tout récupérer.") },
            { title: t("Bulk discounts", "Rabais de quantité"), hint: t("Money off when someone buys several of the same item.", "Un rabais quand quelqu'un achète plusieurs fois le même article.") },
          ]}
          submit={can ? <button type="submit" className={buttonClass}>{t("Save rules", "Enregistrer les règles")}</button> : <span className="text-sm text-zinc-500">{t("Only the owner or a manager can change these.", "Seuls le propriétaire ou un gestionnaire peuvent les modifier.")}</span>}>
          <fieldset disabled={!can} className="flex min-w-0 flex-col gap-4">
            <fieldset>
              <legend className="mb-2 font-medium">{t("Closed every week on", "Fermé chaque semaine le")}</legend>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map(([n, en, f]) => (
                  <label key={n} className="cursor-pointer">
                    <input type="checkbox" name="closedWeekday" value={n} defaultChecked={p.closedWeekdays.includes(n)} className="peer sr-only" />
                    <span className="press inline-block min-w-14 rounded-xl border border-line px-3 py-2 text-center text-sm font-semibold peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2">{fr ? f : en}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2"><input type="checkbox" name="skipClosedDays" defaultChecked={p.skipClosedDays} className="size-4" />
              {t("Don't charge rentals for days I'm closed", "Ne pas facturer les locations pour les jours de fermeture")}</label>
            <p className="text-sm text-zinc-500">{t("Holidays and one-off closed days are set below.", "Les congés et fermetures ponctuelles se règlent plus bas.")}</p>
          </fieldset>
          <fieldset disabled={!can} className="flex min-w-0 flex-col gap-4">
            <label className="flex flex-col gap-1 font-medium sm:max-w-sm">{t("Full refund if a renter cancels at least", "Remboursement complet si le locataire annule au moins")}
              <select name="lateCancelHours" defaultValue={String(p.lateCancelHours)} className={inputClass}>
                {[24, 48, 72].map((h) => <option key={h} value={h}>{t(`${h} hours before pick-up`, `${h} heures avant la prise en charge`)}</option>)}
              </select>
              <span className="font-normal text-zinc-500">{t("Later cancellations get 50% back; you keep your share of the rest.", "Les annulations plus tardives sont remboursées à 50 %; vous gardez votre part du reste.")}</span>
            </label>
          </fieldset>
          <fieldset disabled={!can} className="flex min-w-0 flex-col gap-3">
            {bulkRows.map((row, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                {t("Buy", "Acheter")} <input name={`bulkMin${i}`} type="number" min={2} max={365} defaultValue={row?.minQty ?? ""} className={`${inputClass} w-24`} aria-label={t("Minimum quantity", "Quantité minimale")} />
                {t("or more:", "ou plus :")} <input name={`bulkPct${i}`} type="number" min={1} max={50} defaultValue={row?.percent ?? ""} className={`${inputClass} w-24`} aria-label={t("Percent off", "Pourcentage de rabais")} /> % {t("off", "de rabais")}
              </div>
            ))}
            <p className="text-sm text-zinc-500">{t("Leave a row empty if you don't need it. The biggest tier reached applies.", "Laissez une ligne vide si inutile. Le palier le plus élevé atteint s'applique.")}</p>
          </fieldset>
        </FormSteps>
      </form>

      <section className={card} aria-labelledby="closed">
        <h2 id="closed" className="text-lg font-semibold">{t("Holidays and other closed days", "Congés et autres jours de fermeture")}</h2>
        {can ? (
          <form action={closedDateAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="organizationId" value={store.id} />
            <label className="flex flex-col gap-1">{t("Date", "Date")}<input type="date" name="date" required className={inputClass} /></label>
            <label className="flex flex-col gap-1">{t("Reason (optional)", "Raison (facultatif)")}<input name="reason" maxLength={80} placeholder={t("e.g. Christmas", "p. ex. Noël")} className={inputClass} /></label>
            <button type="submit" className={buttonClass}>{t("Add closed day", "Ajouter")}</button>
          </form>
        ) : null}
        {p.closedDates.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {p.closedDates.map((d) => (
              <li key={d.date} className="flex items-center justify-between gap-3 py-2">
                <span>{d.date}{d.reason ? ` · ${d.reason}` : ""}</span>
                {can ? (
                  <form action={closedDateAction}>
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="date" value={d.date} />
                    <input type="hidden" name="closed" value="false" />
                    <button type="submit" className="text-sm font-semibold text-red-700 underline">{t("Remove", "Retirer")}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-zinc-600">{t("No closed days coming up.", "Aucun jour de fermeture à venir.")}</p>}
      </section>

      <section className={card} aria-labelledby="season">
        <h2 id="season" className="text-lg font-semibold">{t("Seasonal prices", "Prix saisonniers")}</h2>
        <p className="text-zinc-600">{t("Raise prices when demand is high (long weekends, wedding season) or lower them in quiet times. Applies to rental days inside the dates.", "Augmentez les prix quand la demande est forte (longues fins de semaine, saison des mariages) ou baissez-les en période calme. S'applique aux jours de location compris dans les dates.")}</p>
        {p.rules.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {p.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span><strong>{r.name}</strong> · {r.starts} → {r.ends} · <span className={r.percent > 0 ? "text-buy" : "text-kelp"}>{r.percent > 0 ? "+" : ""}{r.percent}%</span>
                  {r.category ? ` · ${catName.get(r.category) ?? r.category}` : ` · ${t("all listings", "toutes les annonces")}`}</span>
                {can ? (
                  <form action={priceRuleAction}>
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="delete" value="1" />
                    <button type="submit" className="text-sm font-semibold text-red-700 underline">{t("Remove", "Retirer")}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {can ? (
          <form action={priceRuleAction} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
            <input type="hidden" name="organizationId" value={store.id} />
            <label className="flex flex-col gap-1 lg:col-span-2">{t("Name", "Nom")}<input name="name" required maxLength={60} placeholder={t("e.g. Wedding season", "p. ex. Saison des mariages")} className={inputClass} /></label>
            <label className="flex flex-col gap-1">{t("From", "Du")}<input type="date" name="starts" required className={inputClass} /></label>
            <label className="flex flex-col gap-1">{t("To", "Au")}<input type="date" name="ends" required className={inputClass} /></label>
            <label className="flex flex-col gap-1">{t("Change (%)", "Variation (%)")}<input type="number" name="percent" min={-50} max={100} required placeholder="+20" className={inputClass} /></label>
            <label className="flex flex-col gap-1">{t("Category", "Catégorie")}
              <select name="category" className={inputClass}><option value="">{t("All listings", "Toutes")}</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}</select>
            </label>
            <button type="submit" className={`${buttonClass} lg:col-span-6 lg:w-fit`}>{t("Add seasonal price", "Ajouter un prix saisonnier")}</button>
          </form>
        ) : null}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Pricing searchParams={searchParams} /></Suspense>
    </main>
  );
}
