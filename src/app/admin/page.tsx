import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { listOpenCases } from "@/modules/admin/cases";
import { requireStaff } from "@/modules/admin/staff";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "./setup-problem";
import { approveRiskAction, closeCaseAction, findOrderAction } from "./actions";
import { STAFF_NOTICES } from "./notices";

export const metadata = { title: "Staff", robots: { index: false } };

const SEVERITY: Record<string, string> = {
  critical: "bg-red-100 text-red-900", high: "bg-orange-100 text-orange-900", medium: "bg-amber-50 text-amber-900", low: "bg-zinc-100 text-zinc-700",
};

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
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Open cases</h1>
          <p className="text-sm text-zinc-500">Your roles: {roles.join(", ")} · <Link href="/admin/insurance" className="underline">Insurance certificates</Link> · <Link href="/admin/emails" className="underline">Emails</Link> · <Link href="/admin/jobs" className="underline">Scheduled jobs</Link> · <Link href="/admin/reviews" className="underline">Reviews</Link> · <Link href="/admin/ratings" className="underline">Customer ratings</Link></p>
        </div>
        <form action={findOrderAction} className="flex gap-2">
          <input name="order" placeholder="RM-…" aria-label="Order number" className={inputClass} />
          <button type="submit" className={buttonClass}>Open order</button>
        </form>
      </header>
      {n ? <p role={n.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${n.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{n.text}</p> : null}
      {cases.length === 0 ? <p className="text-zinc-600">Nothing open.</p> : (
        <ul className="flex flex-col gap-3">
          {cases.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY[c.severity] ?? ""}`}>{c.severity}</span>
                <span className="font-medium text-zinc-900">{c.title}</span>
              </div>
              <p className="text-sm text-zinc-600">{new Date(c.created_at).toLocaleString("en-CA", { timeZone: "America/Moncton" })} · {c.source}</p>
              {c.recommended_action ? <p className="text-sm text-zinc-700">Next: {c.recommended_action}</p> : null}
              {typeof c.evidence?.note === "string" ? <p className="rounded bg-zinc-50 p-2 text-sm text-zinc-700">Vendor: {c.evidence.note}</p> : null}
              {c.evidence?.kind === "risk_review" && Array.isArray(c.evidence.reasons) ? (
                <div className="flex flex-wrap items-center gap-3 rounded bg-amber-50 p-2 text-sm text-amber-950">
                  <span>Why: {(c.evidence.reasons as string[]).join("; ")}</span>
                  <form action={approveRiskAction}>
                    <input type="hidden" name="caseId" value={c.id} />
                    <button type="submit" className="font-medium underline">Approve this customer for this item (7 days)</button>
                  </form>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                {c.order_number ? <Link href={`/admin/orders/${c.order_number}`} className="text-emerald-800 underline">Open {c.order_number}</Link> : null}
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
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Cases searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
