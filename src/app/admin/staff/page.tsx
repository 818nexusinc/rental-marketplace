import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { ALL_STAFF_ROLES, requireStaff } from "@/modules/admin/staff";
import { staffDirectory } from "@/modules/admin/staff-directory";
import { SetupProblem } from "../setup-problem";
import { grantAction, revokeAction } from "./actions";

export const metadata = { title: "Staff roles", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = {
  granted: "Role granted.", revoked: "Role removed.", invalid: "Enter an email and pick a role.",
  no_such_account: "No account with a confirmed email matches. They need to sign up and confirm their email first.",
  last_super_admin: "You can't remove the last super admin.", not_authorized: "Only super admins manage staff roles.",
  not_found: "That person doesn't have that role.", failed: "That didn't work. Please try again.",
};
const WHAT: Record<string, string> = {
  support: "Cases, messages, reviews and ratings", insurance_ops: "Insurance certificates", claims_reviewer: "Deposit decisions on disputed returns",
  compliance: "Reviews, ratings, certificates, audit log", finance: "Refunds, deposit capture, payouts", admin: "Everything except staff roles",
  super_admin: "Everything, including staff roles",
};

async function Staff({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/staff");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!roles.includes("super_admin")) return <p className="text-zinc-600">Only super admins manage staff roles.</p>;
  const { notice } = await searchParams;
  const people = await staffDirectory(user.id);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Staff roles</h1>
        <p className="text-sm text-zinc-600">Give each person only the roles their work needs. Every change is recorded in the audit log.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      <form action={grantAction} className="flex flex-wrap items-end gap-3 rounded-xl border border-line p-4 text-sm">
        <label className="flex min-w-60 flex-1 flex-col gap-1 font-medium">Email of their account
          <input name="email" type="email" required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 font-medium">Role
          <select name="role" className={inputClass}>{ALL_STAFF_ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}</select>
        </label>
        <button type="submit" className={buttonClass}>Grant</button>
      </form>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {people.map((p) => (
          <li key={p.profile_id} className="flex flex-col gap-2 p-4 text-sm">
            <p><span className="font-medium">{p.display_name || "(no name)"}</span> <span className="text-zinc-500">{p.email}</span></p>
            <div className="flex flex-wrap gap-2">
              {p.roles.map((r) => (
                <form key={r} action={revokeAction} className="flex items-center gap-1 rounded-full border border-line px-3 py-1">
                  <input type="hidden" name="profileId" value={p.profile_id} />
                  <input type="hidden" name="role" value={r} />
                  <span title={WHAT[r]}>{r.replace(/_/g, " ")}</span>
                  <button type="submit" aria-label={`Remove ${r} from ${p.display_name}`} className="ml-1 text-zinc-500 hover:text-danger">×</button>
                </form>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <dl className="grid gap-2 text-sm text-zinc-600 sm:grid-cols-2">
        {ALL_STAFF_ROLES.map((r) => <div key={r}><dt className="font-medium text-zinc-800">{r.replace(/_/g, " ")}</dt><dd>{WHAT[r]}</dd></div>)}
      </dl>
    </div>
  );
}

export default function AdminStaffPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Staff searchParams={searchParams} /></Suspense>
    </main>
  );
}
