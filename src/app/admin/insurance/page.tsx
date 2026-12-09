import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { CAN_REVIEW_INSURANCE, hasAny, requireStaff } from "@/modules/admin/staff";
import { listCertificatesForStaff, type StaffCertificate } from "@/modules/protection/insurance";
import { coverageLabel } from "@/modules/protection/insurance-schema";
import { formatCad } from "@/modules/sharing/format";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../setup-problem";
import { STAFF_NOTICES } from "../notices";
import { reviewCertificateAction } from "./actions";

export const metadata = { title: "Insurance certificates", robots: { index: false } };

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });

function Facts({ c }: { c: StaffCertificate }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-zinc-500">Store</dt>
      <dd>{c.store_handle ? <Link href={`/v/${c.store_handle}`} className="underline">{c.store_name}</Link> : c.store_name}</dd>
      <dt className="text-zinc-500">Coverage</dt><dd>{coverageLabel(c.coverage_type)}</dd>
      <dt className="text-zinc-500">Insured</dt><dd>{c.insured_legal_name}</dd>
      <dt className="text-zinc-500">Insurer</dt><dd>{c.insurer_name}</dd>
      <dt className="text-zinc-500">Policy</dt><dd>{c.policy_number}</dd>
      <dt className="text-zinc-500">Limit</dt><dd>{c.limit_cents != null ? formatCad(c.limit_cents) : "Not given"}</dd>
      <dt className="text-zinc-500">Dates</dt><dd>{day(c.effective_on)} to {day(c.expires_on)}</dd>
      <dt className="text-zinc-500">File</dt>
      <dd>{c.document_url ? <a href={c.document_url} target="_blank" rel="noreferrer" className="text-emerald-800 underline">Open certificate</a> : "Missing"}
        {c.document_sha256 ? <span className="ml-2 font-mono text-xs text-zinc-400" title="SHA-256 of the uploaded file">{c.document_sha256.slice(0, 12)}…</span> : null}</dd>
    </dl>
  );
}

async function Queue({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { roles } = await requireStaff("/admin/insurance");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const canReview = hasAny(roles, CAN_REVIEW_INSURANCE);
  const { notice } = await searchParams;
  const n = notice ? STAFF_NOTICES[notice] : undefined;
  let data;
  try {
    data = await listCertificatesForStaff();
  } catch (e) {
    return <SetupProblem detail={e instanceof Error ? e.message : String(e)} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Insurance certificates</h1>
        <p className="text-sm text-zinc-600">
          Check each certificate against the file: the insured name matches the store, the dates and policy number match, and the
          insurer is real. Verifying gives the store a public &quot;Insurance certificate verified&quot; badge until the end date. It
          does not make any order insured.
        </p>
      </header>
      {n ? <p role={n.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${n.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{n.text}</p> : null}

      <section aria-labelledby="pending" className="flex flex-col gap-3">
        <h2 id="pending" className="text-xl font-semibold text-zinc-900">Waiting for review ({data.pending.length})</h2>
        {data.pending.length === 0 ? <p className="text-zinc-600">Nothing waiting.</p> : data.pending.map((c) => (
          <article key={c.id} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4">
            <p className="text-xs text-zinc-500">Uploaded {new Date(c.created_at).toLocaleString("en-CA", { timeZone: "America/Moncton" })}</p>
            <Facts c={c} />
            {canReview ? (
              <form action={reviewCertificateAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="certificateId" value={c.id} />
                <input name="note" placeholder="Note for the store (required to reject)" aria-label="Note for the store" className={`${inputClass} w-72`} />
                <button name="decision" value="verify" className={buttonClass}>Verify</button>
                <button name="decision" value="reject" className="text-sm text-red-800 underline">Reject</button>
              </form>
            ) : <p className="text-sm text-zinc-500">Your staff role can view but not decide.</p>}
          </article>
        ))}
      </section>

      <section aria-labelledby="verified" className="flex flex-col gap-3">
        <h2 id="verified" className="text-xl font-semibold text-zinc-900">Verified and current ({data.verified.length})</h2>
        {data.verified.length === 0 ? <p className="text-zinc-600">None yet.</p> : data.verified.map((c) => (
          <details key={c.id} className="rounded-xl border border-zinc-200 p-4">
            <summary className="cursor-pointer font-medium text-zinc-900">{c.store_name}: {coverageLabel(c.coverage_type)}, until {day(c.expires_on)}</summary>
            <div className="mt-3 flex flex-col gap-3">
              <Facts c={c} />
              {canReview ? (
                <form action={reviewCertificateAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="certificateId" value={c.id} />
                  <input name="note" required placeholder="Why (e.g. policy cancelled)" aria-label="Reason for revoking" className={`${inputClass} w-72`} />
                  <button name="decision" value="revoke" className="text-sm text-red-800 underline">Revoke</button>
                </form>
              ) : null}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}

export default function InsuranceReviewPage(props: { searchParams: Promise<{ notice?: string }> }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Queue searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
