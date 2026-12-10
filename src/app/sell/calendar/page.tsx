import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { dayList, storeCalendar, storeRentableListings, usageByDay } from "@/modules/inventory/blocks";
import { getActiveStore } from "@/modules/vendors/service";
import { blockAction, cancelBlockAction } from "./actions";

export const generateMetadata = localTitle("Calendar", "Calendrier");

type SP = Promise<{ store?: string; notice?: string; from?: string }>;
const DAYS = 28;

const NOTICES: Record<string, [string, string]> = {
  blocked: ["Dates blocked. Customers see them as unavailable.", "Dates bloquées. Les clients les voient comme non disponibles."],
  unblocked: ["Block removed. Those dates are open again.", "Blocage retiré. Ces dates sont de nouveau ouvertes."],
  insufficient_inventory: ["Not enough units free on those dates (bookings or other blocks already use them).", "Pas assez d'unités libres à ces dates (réservations ou autres blocages)."],
  invalid_dates: ["Check the dates: the end can't be before the start.", "Vérifiez les dates : la fin ne peut pas précéder le début."],
  in_the_past: ["Those dates are in the past.", "Ces dates sont passées."],
  too_long: ["A block can be at most a year long.", "Un blocage peut durer au plus un an."],
  invalid_amount: ["Enter the amount in dollars, like 45 or 45.50.", "Entrez le montant en dollars, p. ex. 45 ou 45,50."],
  not_allowed: ["Your role in this store can't change the calendar.", "Votre rôle ne permet pas de modifier le calendrier."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

const KIND: Record<string, { en: string; fr: string; cell: string }> = {
  booking: { en: "Booked online", fr: "Réservé en ligne", cell: "bg-rent" },
  offline_booking: { en: "Booked offline", fr: "Réservé hors ligne", cell: "bg-buy" },
  maintenance: { en: "Maintenance", fr: "Entretien", cell: "bg-warn" },
  own_use: { en: "Own use", fr: "Usage personnel", cell: "bg-zinc-500" },
};

function today() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Moncton" }); }
function shift(d: string, n: number) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

async function Calendar({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/calendar");
  const { store: storeId, notice, from: fromParam } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : today();
  const [entries, listings] = await Promise.all([storeCalendar(store.id, from, DAYS), storeRentableListings(store.id)]);
  const days = dayList(from, DAYS);
  const usage = usageByDay(entries);
  const canEdit = ["owner", "manager", "staff", "warehouse"].includes(store.role);
  const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "narrow", day: "numeric", timeZone: "UTC" });
  const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  const blocks = entries.filter((e) => e.block_id);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Calendar", "Calendrier")}</h1>
        <p className="text-zinc-700">{t("Bookings and blocked dates for each item. Block dates for bookings you take by phone or in person, for maintenance, or when you need the item yourself: customers then see those days as unavailable.",
          "Réservations et dates bloquées pour chaque article. Bloquez des dates pour les réservations prises par téléphone ou en personne, l'entretien ou votre usage personnel : les clients voient alors ces jours comme non disponibles.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}

      <section aria-labelledby="grid" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="grid" className="text-lg font-semibold">{long(days[0])} – {long(days[days.length - 1])}</h2>
          <nav className="flex gap-2 text-sm" aria-label={t("Weeks", "Semaines")}>
            <Link href={`/sell/calendar?store=${store.id}&from=${shift(from, -14)}`} className="rounded-lg border border-line-strong px-3 py-1.5">{t("← Earlier", "← Avant")}</Link>
            <Link href={`/sell/calendar?store=${store.id}`} className="rounded-lg border border-line-strong px-3 py-1.5">{t("Today", "Aujourd'hui")}</Link>
            <Link href={`/sell/calendar?store=${store.id}&from=${shift(from, 14)}`} className="rounded-lg border border-line-strong px-3 py-1.5">{t("Later →", "Après →")}</Link>
          </nav>
        </div>
        {listings.length === 0 ? <p className="text-zinc-600">{t("No items with stock yet.", "Aucun article en stock pour l'instant.")}</p> : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 min-w-40 bg-white p-2 text-left font-semibold">{t("Item", "Article")}</th>
                  {days.map((d) => <th key={d} scope="col" className="min-w-7 p-1 text-center font-medium text-zinc-500">{dayLabel(d)}</th>)}
                </tr>
              </thead>
              <tbody>
                {listings.map((l) => {
                  const u = usage.get(l.id);
                  return (
                    <tr key={l.id} className="border-t border-line">
                      <th scope="row" className="sticky left-0 z-10 bg-white p-2 text-left font-medium">{l.title} <span className="text-zinc-500">×{l.on_hand}</span></th>
                      {days.map((d) => {
                        const used = u?.get(d) ?? 0;
                        const kinds = entries.filter((e) => e.product_id === l.id && e.starts_on <= d && e.ends_on >= d).map((e) => e.kind);
                        const tone = used === 0 ? "" : used >= l.on_hand ? (KIND[kinds[0]]?.cell ?? "bg-zinc-500") : "bg-rent/30";
                        return <td key={d} className="p-0.5"><div title={kinds.map((k) => (fr ? KIND[k].fr : KIND[k].en)).join(", ")} className={`h-6 rounded ${tone} ${used ? "" : "bg-fog"}`}>
                          <span className="sr-only">{used}/{l.on_hand}</span></div></td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <ul className="flex flex-wrap gap-4 text-xs text-zinc-600">
          {Object.entries(KIND).map(([k, v]) => <li key={k} className="flex items-center gap-1.5"><span className={`inline-block h-3 w-3 rounded ${v.cell}`} />{fr ? v.fr : v.en}</li>)}
          <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded bg-rent/30" />{t("Some units in use", "Certaines unités utilisées")}</li>
        </ul>
      </section>

      {canEdit && listings.length ? (
        <section aria-labelledby="block" className="flex flex-col gap-3">
          <h2 id="block" className="text-lg font-semibold">{t("Block dates", "Bloquer des dates")}</h2>
          <form action={blockAction} className="grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
            <input type="hidden" name="organizationId" value={store.id} />
            <label className="flex flex-col gap-1 font-medium sm:col-span-2">{t("Item", "Article")}
              <select name="productId" className={inputClass}>{listings.map((l) => <option key={l.id} value={l.id}>{l.title} (×{l.on_hand})</option>)}</select>
            </label>
            <label className="flex flex-col gap-1 font-medium">{t("From", "Du")}<input name="from" type="date" required min={today()} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("To (included)", "Au (inclus)")}<input name="to" type="date" min={today()} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Units", "Unités")}<input name="quantity" type="number" min={1} max={999} defaultValue={1} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Why", "Raison")}
              <select name="kind" className={inputClass}>
                <option value="offline_booking">{t("Booked offline (phone, in person)", "Réservé hors ligne (téléphone, en personne)")}</option>
                <option value="maintenance">{t("Maintenance or repair", "Entretien ou réparation")}</option>
                <option value="own_use">{t("I need it myself", "J'en ai besoin moi-même")}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-medium">{t("Customer (offline bookings, private)", "Client (hors ligne, privé)")}<input name="customerName" maxLength={120} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Amount charged, $ (for your records)", "Montant facturé, $ (pour vos dossiers)")}<input name="amount" inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium sm:col-span-2">{t("Note (private)", "Note (privée)")}<input name="note" maxLength={500} className={inputClass} /></label>
            <p className="text-zinc-600 sm:col-span-2">{t("Offline bookings aren't paid, held or protected through the platform: no deposit hold, no refunds, no help from our team.",
              "Les réservations hors ligne ne sont ni payées, ni retenues, ni protégées par la plateforme : pas de dépôt, pas de remboursement, pas d'aide de notre équipe.")}</p>
            <button type="submit" className={`${buttonClass} self-start`}>{t("Block these dates", "Bloquer ces dates")}</button>
          </form>
        </section>
      ) : null}

      {blocks.length ? (
        <section aria-labelledby="blocks" className="flex flex-col gap-3">
          <h2 id="blocks" className="text-lg font-semibold">{t("Blocked dates", "Dates bloquées")}</h2>
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {blocks.map((b) => (
              <li key={b.block_id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span><span className="font-medium">{b.title}</span> · {fr ? KIND[b.kind].fr : KIND[b.kind].en} · {long(b.starts_on)}{b.ends_on !== b.starts_on ? ` – ${long(b.ends_on)}` : ""} · ×{b.quantity}{b.label ? ` · ${b.label}` : ""}</span>
                {canEdit ? (
                  <form action={cancelBlockAction}>
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="blockId" value={b.block_id!} />
                    <button type="submit" className="rounded-lg px-3 py-1.5 font-medium text-danger hover:bg-danger-soft">{t("Unblock", "Débloquer")}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="text-xs text-zinc-500">{t("Amounts for offline bookings are only for your records; see Insights for totals.", "Les montants hors ligne servent seulement à vos dossiers; voyez Statistiques pour les totaux.")}</p>
    </div>
  );
}

export default function CalendarPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Calendar searchParams={searchParams} /></Suspense>
    </main>
  );
}
