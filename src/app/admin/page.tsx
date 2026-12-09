import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { listOpenCases } from "@/modules/admin/cases";
import { requireStaff } from "@/modules/admin/staff";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "./setup-problem";
import { approveRiskAction, closeCaseAction, findOrderAction } from "./actions";
import { STAFF_NOTICES } from "./notices";
import { platformSnapshot, type PlatformSnapshot } from "@/modules/admin/snapshot";
import { formatCad } from "@/modules/sharing/format";
import { Icon, type IconName } from "@/components/dashboard/icons";
import { Panel } from "@/components/dashboard/shell";

export const metadata = { title: "Staff", robots: { index: false } };

const SEVERITY: Record<string, string> = {
  critical: "bg-danger text-white", high: "bg-danger-soft text-danger", medium: "bg-warn-soft text-warn", low: "bg-fog text-zinc-700",
};
const SEVERITY_BAR: Record<string, string> = { critical: "border-l-danger", high: "border-l-danger/60", medium: "border-l-warn", low: "border-l-line-strong" };

async function Cases({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { roles } = await requireStaff("/admin");
  const { notice } = await searchParams;
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  let cases;
  try {
    cases = await listOpenCases();
  } catch (e) {
    return <SetupProblem detail={e instanceof Error ? e.message : String(e)} />;
  }
  const n = notice ? STAFF_NOTICES[notice] : undefined;
  const snapshot = await platformSnapshot().catch(() => null);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">Signed in as {roles.join(", ").replace(/_/g, " ")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Staff overview</h1>
        </div>
        <form action={findOrderAction} className="flex gap-2">
          <input name="order" placeholder="RM-…" aria-label="Order number" className={`${inputClass} w-44`} />
          <button type="submit" className={`${buttonClass} whitespace-nowrap`}>Open order</button>
        </form>
      </header>
      {snapshot ? <Snapshot s={snapshot} cases={cases.length} critical={cases.filter((c) => c.severity === "critical" || c.severity === "high").length} /> : null}
      {n ? <p role={n.error ? "alert" : "status"} className={`enter rounded-xl px-4 py-3 text-ink ${n.error ? "bg-danger-soft" : "bg-kelp-soft"}`}>{n.text}</p> : null}
      <h2 className="text-lg font-semibold text-ink">Open cases <span className="font-normal text-zinc-500 tabular-nums">{cases.length}</span></h2>
      {cases.length === 0 ? <p className="rounded-2xl border border-line bg-white p-6 text-zinc-600">Nothing open. New problems, risk reviews and failed payouts land here.</p> : (
        <ul className="flex flex-col gap-3">
          {cases.map((c) => (
            <li key={c.id} className={`flex flex-col gap-2 rounded-2xl border border-l-4 border-line bg-white p-5 ${SEVERITY_BAR[c.severity] ?? ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY[c.severity] ?? ""}`}>{c.severity}</span>
                <span className="font-medium text-ink">{c.title}</span>
              </div>
              <p className="text-sm text-zinc-600">{new Date(c.created_at).toLocaleString("en-CA", { timeZone: "America/Moncton" })} · {c.source}</p>
              {c.recommended_action ? <p className="text-sm text-zinc-700">Next: {c.recommended_action}</p> : null}
              {typeof c.evidence?.note === "string" ? <p className="rounded-lg bg-fog p-3 text-sm text-zinc-700">Vendor: {c.evidence.note}</p> : null}
              {c.evidence?.kind === "risk_review" && Array.isArray(c.evidence.reasons) ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-warn-soft p-3 text-sm text-ink">
                  <span>Why: {(c.evidence.reasons as string[]).join("; ")}</span>
                  <form action={approveRiskAction}>
                    <input type="hidden" name="caseId" value={c.id} />
                    <button type="submit" className="font-medium underline">Approve this customer for this item (7 days)</button>
                  </form>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                {c.order_number ? <Link href={`/admin/orders/${c.order_number}`} className="font-semibold text-rent hover:underline">Open {c.order_number}</Link> : null}
                <form action={closeCaseAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="caseId" value={c.id} />
                  <input name="note" placeholder="Note" aria-label="Resolution note" className={`${inputClass} w-56`} />
                  <button name="status" value="resolved" className="text-sm underline">Mark resolved</button>
                  <button name="status" value="dismissed" className="text-sm text-zinc-500 underline">Dismiss</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminPage(props: { searchParams: Promise<{ notice?: string }> }) {
  return (
    <main className="w-full max-w-6xl">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Cases searchParams={props.searchParams} /></Suspense>
    </main>
  );
}

function Snapshot({ s, cases, critical }: { s: PlatformSnapshot; cases: number; critical: number }) {
  const max = Math.max(...s.ordersByDay.map((d) => d.count), 1);
  const queues: { href: string; label: string; n: number; icon: IconName }[] = [
    { href: "/admin/insurance", label: "Certificates to check", n: s.pendingCertificates, icon: "insurance" },
    { href: "/admin/reviews", label: "Reviews reported by stores", n: s.reportedReviews, icon: "reviews" },
    { href: "/admin/ratings", label: "Ratings disputed by customers", n: s.disputedRatings, icon: "ratings" },
  ];
  const tiles = [
    { label: "Open cases", value: String(cases), note: critical ? `${critical} high or critical` : "None urgent", danger: critical > 0 },
    { label: "Paid orders, 30 days", value: String(s.orders30d), note: `${formatCad(s.paidCents30d)} charged` },
    { label: "Members", value: String(s.members), note: `${s.newMembers7d} joined this week` },
    { label: "Live listings", value: String(s.liveListings), note: `${s.stores} stores` },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-4 sm:p-5">
            <span className="text-sm text-zinc-600">{t.label}</span>
            <span className={`text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px] ${t.danger ? "text-danger" : "text-ink"}`}>{t.value}</span>
            <span className="text-xs text-zinc-500 sm:text-sm">{t.note}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel id="orders-chart" title="Paid orders per day, last 14 days">
          <ol className="grid h-32 items-end gap-1.5 border-b border-line-strong" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
            {s.ordersByDay.map((d, i) => (
              <li key={d.day} tabIndex={0} aria-label={`${d.day}: ${d.count} orders`} className="group relative flex h-full items-end">
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-lg bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus:block">{d.count}</span>
                <span className={`block w-full rounded-t-[4px] ${i === s.ordersByDay.length - 1 ? "bg-rent" : "bg-rent/45"}`} style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0 }} />
              </li>
            ))}
          </ol>
          <div className="mt-2 flex justify-between text-xs text-zinc-500" aria-hidden="true">
            <span>{s.ordersByDay[0]?.day.slice(5)}</span><span>Today</span>
          </div>
        </Panel>
        <Panel id="queues" title="Review queues">
          <ul className="-mx-2 flex flex-col">
            {queues.map((q) => (
              <li key={q.href}>
                <Link href={q.href} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-fog">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-fog text-zinc-700"><Icon name={q.icon} className="h-5 w-5" /></span>
                  <span className="flex-1 text-sm font-medium text-ink">{q.label}</span>
                  <span className={`min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums ${q.n ? "bg-rent text-white" : "bg-fog text-zinc-500"}`}>{q.n}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
