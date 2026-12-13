import { Suspense } from "react";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCad } from "@/modules/sharing/format";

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
  const days = RANGES.includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  const db = await createSupabaseServerClient();
  const [sales, products, stores, users, inventory] = await Promise.all([
    db.rpc("report_sales", { p_days: days }), db.rpc("report_products", { p_days: days }), db.rpc("report_stores", { p_days: days }),
    db.rpc("report_users", { p_days: days }), db.rpc("report_inventory"),
  ]);
  if (sales.error) return <p className="rounded-lg bg-warn/10 p-3 text-sm">Reports are for finance and admin roles.</p>;
  const s = ((sales.data ?? []) as Sales[])[0];
  const inv = ((inventory.data ?? []) as Inventory[])[0];
  const prods = (products.data ?? []) as Product[];
  const refunded = [...prods].filter((p) => p.refunds > 0).sort((a, b) => b.refunds - a.refunds).slice(0, 10);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
        <nav className="flex gap-2 text-sm">{RANGES.map((r) => <a key={r} href={`/admin/reports?days=${r}`} className={`rounded-full border px-3 py-1 ${r === days ? "border-ink bg-ink text-white" : "border-line"}`}>{r} days</a>)}</nav>
      </div>
      <p className="text-sm text-zinc-600">Live orders only (sandbox orders are left out).</p>
      {s ? (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Paid orders" value={s.orders} /><Tile label="Sales" value={formatCad(Number(s.gross_cents))} />
          <Tile label="Commission" value={formatCad(Number(s.commission_cents))} /><Tile label="Refunded" value={formatCad(Number(s.refunded_cents))} />
          <Tile label="Fees" value={formatCad(Number(s.fees_cents))} /><Tile label="Tax collected" value={formatCad(Number(s.tax_cents))} />
          <Tile label="Cancelled" value={s.cancelled} />
          {inv ? <Tile label="Listings live / waiting" value={`${inv.listings} / ${inv.pending_review}`} /> : null}
          {inv ? <Tile label="Rental units" value={inv.rental_units} /> : null}
          {inv ? <Tile label="For-sale stock value" value={formatCad(Number(inv.sale_value_cents))} /> : null}
        </section>
      ) : null}
      <ReportTable title="Top products" head={["Listing", "Store", "Orders", "Sales", "Refunds"]}
        rows={prods.slice(0, 20).map((p) => [p.title, p.store, p.orders, formatCad(Number(p.revenue_cents)), p.refunds])} />
      <ReportTable title="Most refunded" head={["Listing", "Store", "Refunds", "Orders"]} rows={refunded.map((p) => [p.title, p.store, p.refunds, p.orders])} />
      <ReportTable title="Stores" head={["Store", "Status", "Live listings", "Orders", "Sales", "Cancelled", "Rating"]}
        rows={((stores.data ?? []) as Store[]).map((v) => [v.store, v.status, v.listings, v.orders, formatCad(Number(v.revenue_cents)), v.cancellations, v.rating ?? "—"])} />
      <ReportTable title="Customers" head={["Name", "Joined", "Orders", "Spent", "Points", "Account"]}
        rows={((users.data ?? []) as User[]).slice(0, 50).map((u) => [u.display_name, u.joined, u.orders, formatCad(Number(u.spent_cents)), u.points, u.suspended ? "Suspended" : "OK"])} />
    </div>
  );
}

function ReportTable({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <section className="overflow-x-auto">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-zinc-500">Nothing in this period.</p> : (
        <table className="w-full text-left text-sm">
          <thead className="text-zinc-500"><tr>{head.map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="p-2 tabular-nums">{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Reports searchParams={searchParams} /></Suspense></main>;
}
