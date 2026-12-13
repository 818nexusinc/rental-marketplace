import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { retentionPolicies, retentionPreview, staffClosureRequests } from "@/modules/privacy/closure";
import { SetupProblem } from "../setup-problem";
import { closeAccountAction, retentionAction } from "./actions";

export const metadata = { title: "Privacy", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = {
  closed: "Account closed and sign-in blocked.",
  closed_signin_open: "Account closed, but blocking sign-in failed. Ban the user in Supabase Auth by hand.",
  blocked: "Can't close yet: something is still open (see the list).", not_open: "That request is already handled.",
  confirm: "Tick the box to confirm.", not_authorized: "Your staff role can't do that.", invalid_days: "Keep periods are 30 to 3,650 days.",
  retention_saved: "Retention policy saved.", failed: "That didn't work. Please try again.",
};
const BLOCKERS: Record<string, string> = {
  open_orders_as_customer: "Open orders as a customer", open_orders_at_own_store: "Open orders at a store they own",
  deposits_held: "Deposits still held", store_payouts_due: "Payouts still due to their store",
};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Moncton" });

async function Privacy({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/privacy");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["support", "compliance", "admin", "super_admin"])) return <p className="text-zinc-600">Your staff role can&apos;t handle privacy requests.</p>;
  const { notice } = await searchParams;
  const [requests, policies, preview] = await Promise.all([staffClosureRequests(user.id), retentionPolicies(), retentionPreview()]);
  const due = new Map(preview.map((p) => [p.data_kind, p.due]));
  const superAdmin = roles.includes("super_admin");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Privacy</h1>
        <p className="text-sm text-zinc-600">Account closures and data retention. See docs/PRIVACY_MODEL.md: retention periods are proposals until a privacy review approves them.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}

      <section aria-labelledby="closures" className="flex flex-col gap-3">
        <h2 id="closures" className="text-lg font-semibold">Account closure requests</h2>
        {requests.length === 0 ? <p className="text-zinc-600">None.</p> : (
          <ul className="flex flex-col gap-3">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
                <p><span className="font-medium">{r.display_name}</span> · asked {day(r.created_at)} · {r.status}</p>
                {r.reason ? <p className="text-zinc-700">“{r.reason}”</p> : null}
                {r.status === "open" ? (r.blockers.length ? (
                  <ul className="list-disc pl-5 text-warn">{r.blockers.map((b) => { const [k, n] = b.split(" "); return <li key={b}>{BLOCKERS[k] ?? k} {n}</li>; })}</ul>
                ) : (
                  <form action={closeAccountAction} className="flex flex-col gap-2">
                    <input type="hidden" name="requestId" value={r.id} />
                    <input name="note" maxLength={1000} placeholder="Note (optional)" className={`${inputClass} max-w-md`} />
                    <label className="flex items-center gap-2"><input type="checkbox" name="confirm" /> Remove their name, phone, home address and team access, hide their stores, and block sign-in. Orders and payments stay for record keeping.</label>
                    <button type="submit" className="w-fit rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">Close account</button>
                  </form>
                )) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500">Also ask Stripe to redact any Identity verification for the person (Stripe dashboard), since ID images live there, not here.</p>
      </section>

      <section aria-labelledby="retention" className="flex flex-col gap-3">
        <h2 id="retention" className="text-lg font-semibold">Data retention</h2>
        <p className="text-sm text-zinc-600">The hourly job removes data only for policies a super admin has turned on. &ldquo;Due&rdquo; is what would be removed now.</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {policies.map((p) => (
            <li key={p.data_kind} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">{p.data_kind.replace(/_/g, " ")} · {p.enabled ? `on since ${p.approved_at ? day(p.approved_at) : "?"}` : "off"}</span>
                <span className="text-zinc-600">{p.description} Due now: {due.get(p.data_kind) ?? 0}.</span>
              </div>
              {superAdmin ? (
                <form action={retentionAction} className="flex items-center gap-2">
                  <input type="hidden" name="kind" value={p.data_kind} />
                  <label className="sr-only" htmlFor={`d-${p.data_kind}`}>Keep days</label>
                  <input id={`d-${p.data_kind}`} name="days" type="number" min={30} max={3650} defaultValue={p.keep_days} className={`${inputClass} w-24`} />
                  <button type="submit" name="enabled" value={p.enabled ? "0" : "1"} className="rounded-lg border border-line-strong px-3 py-2 font-medium">{p.enabled ? "Turn off" : "Approve and turn on"}</button>
                </form>
              ) : <span className="text-zinc-500">{p.keep_days} days</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function AdminPrivacyPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Privacy searchParams={searchParams} /></Suspense>
    </main>
  );
}
