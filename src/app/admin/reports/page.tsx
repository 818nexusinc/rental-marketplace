import { Suspense } from "react";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCad } from "@/modules/sharing/format";
import { staffT, type T } from "@/lib/staff-lang";

export const metadata = { title: "Reports", robots: { index: false } };
type SP = Promise<{ days?: string }>;
const RANGES = [7, 30, 90, 365];

type Sales = { orders: number; gross_cents: number; commission_cents: number; fees_cents: number; tax_cents: number; refunded_cents: number; cancelled: number };
type Product = { share_code: string; title: string; store: string; orders: number; revenue_cents: number; refunds: number };
type Store = { organization_id: string; store: string; status: string; listings: number; orders: number; revenue_cents: number; cancellations: number; rating: number | null };
type User = { profile_id: string; display_name: string; joined: string; orders: number; spent_cents: number; points: number; suspended: boolean };
type Inventory = { listings: number; rental_units: number; sale_units: number; sale_value_cents: number; pending_review: number };

function Tile({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-xl border border-line p-3"><p className="text-xs text-zinc-500">{label}</p><p className="text-xl font-semibold tabular-nums">{value}</p></div>;
}

async function Reports({ searchParams }: { searchParams: SP }) {
  await requireStaff("/admin/reports");
  const { fr, t } = await staffT();
  const cad = (c: number) => formatCad(c, fr ? "fr-CA" : "en-CA");
  const days = RANGES.includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  const db = await createSupabaseServerClient();
  const [sales, products, stores, users, inventory] = await Promise.all([
    db.rpc("report_sales", { p_days: days }), db.rpc("report_products", { p_days: days }), db.rpc("report_stores", { p_days: days }),
    db.rpc("report_users", { p_days: days }), db.rpc("report_inventory"),
  ]);
  if (sales.error) return <p className="rounded-lg bg-warn/10 p-3 text-sm">{t("Reports are for finance and admin roles.", "Les rapports sont réservés aux rôles finances et administration.")}</p>;
  const s = ((sales.data ?? []) as Sales[])[0];
  const inv = ((inventory.data ?? []) as Inventory[])[0];
  const prods = (products.data ?? []) as Product[];
  const refunded = [...prods].filter((p) => p.refunds > 0).sort((a, b) => b.refunds - a.refunds).slice(0, 10);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t("Reports", "Rapports")}</h1>
        <nav className="flex gap-2 text-sm">{RANGES.map((r) => <a key={r} href={`/admin/reports?days=${r}`} className={`rounded-full border px-3 py-1 ${r === days ? "border-ink bg-ink text-white" : "border-line"}`}>{r} {t("days", "jours")}</a>)}</nav>
      </div>
      <p className="text-sm text-zinc-600">{t("Live orders only (sandbox orders are left out).", "Commandes réelles seulement (les commandes de test sont exclues).")}</p>
      {s ? (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label={t("Paid orders", "Commandes payées")} value={s.orders} /><Tile label={t("Sales", "Ventes")} value={cad(Number(s.gross_cents))} />
          <Tile label={t("Commission", "Commission")} value={cad(Number(s.commission_cents))} /><Tile label={t("Refunded", "Remboursé")} value={cad(Number(s.refunded_cents))} />
          <Tile label={t("Fees", "Frais")} value={cad(Number(s.fees_cents))} /><Tile label={t("Tax collected", "Taxes perçues")} value={cad(Number(s.tax_cents))} />
          <Tile label={t("Cancelled", "Annulées")} value={s.cancelled} />
          {inv ? <Tile label={t("Listings live / waiting", "Annonces en ligne / en attente")} value={`${inv.listings} / ${inv.pending_review}`} /> : null}
          {inv ? <Tile label={t("Rental units", "Unités en location")} value={inv.rental_units} /> : null}
          {inv ? <Tile label={t("For-sale stock value", "Valeur du stock à vendre")} value={cad(Number(inv.sale_value_cents))} /> : null}
        </section>
      ) : null}
      <ReportTable t={t} title={t("Top products", "Meilleurs produits")} head={[t("Listing", "Annonce"), t("Store", "Boutique"), t("Orders", "Commandes"), t("Sales", "Ventes"), t("Refunds", "Remboursements")]}
        rows={prods.slice(0, 20).map((p) => [p.title, p.store, p.orders, cad(Number(p.revenue_cents)), p.refunds])} />
      <ReportTable t={t} title={t("Most refunded", "Les plus remboursés")} head={[t("Listing", "Annonce"), t("Store", "Boutique"), t("Refunds", "Remboursements"), t("Orders", "Commandes")]} rows={refunded.map((p) => [p.title, p.store, p.refunds, p.orders])} />
      <ReportTable t={t} title={t("Stores", "Boutiques")} head={[t("Store", "Boutique"), t("Status", "État"), t("Live listings", "Annonces en ligne"), t("Orders", "Commandes"), t("Sales", "Ventes"), t("Cancelled", "Annulées"), t("Rating", "Note")]}
        rows={((stores.data ?? []) as Store[]).map((v) => [v.store, v.status, v.listings, v.orders, cad(Number(v.revenue_cents)), v.cancellations, v.rating ?? "—"])} />
      <ReportTable t={t} title={t("Customers", "Clients")} head={[t("Name", "Nom"), t("Joined", "Inscription"), t("Orders", "Commandes"), t("Spent", "Dépensé"), t("Points", "Points"), t("Account", "Compte")]}
        rows={((users.data ?? []) as User[]).slice(0, 50).map((u) => [u.display_name, u.joined, u.orders, cad(Number(u.spent_cents)), u.points, u.suspended ? t("Suspended", "Suspendu") : "OK"])} />
    </div>
  );
}

function ReportTable({ title, head, rows, t }: { title: string; head: string[]; rows: (string | number)[][]; t: T }) {
  return (
    <section className="overflow-x-auto">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-zinc-500">{t("Nothing in this period.", "Rien pour cette période.")}</p> : (
        <table className="w-full text-left text-sm">
          <thead className="text-zinc-500"><tr>{head.map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="p-2 tabular-nums">{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Reports searchParams={searchParams} /></Suspense></main>;
}
