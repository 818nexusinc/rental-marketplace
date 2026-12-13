import Link from "next/link";
import { FormSteps } from "@/components/form-steps";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { formatCad } from "@/modules/sharing/format";
import { SetupProblem } from "../setup-problem";
import { savePolicyAction } from "./actions";

export const metadata = { title: "Corporate insurance", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = { saved: "Policy saved.", invalid: "Fill in insurer, policy number, coverage and valid dates.", not_authorized: "Your staff role can't edit the register.", failed: "That didn't save." };
const COVERAGE: Record<string, string> = { commercial_general_liability: "Commercial general liability", cyber: "Cyber", errors_omissions: "Errors and omissions",
  directors_officers: "Directors and officers", property: "Property", crime: "Crime", other: "Other" };

interface Policy { id: string; insurer: string; broker: string | null; policy_number: string; coverage: string; description: string | null; limit_per_occurrence_cents: number | null;
  aggregate_limit_cents: number | null; deductible_cents: number | null; starts_on: string; ends_on: string; covers_platform_users: boolean; notes: string | null }

async function Register({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/corporate-insurance");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["insurance_ops", "compliance", "finance", "admin", "super_admin"])) return <p className="text-zinc-600">Your staff role can&apos;t see the insurance register.</p>;
  const { notice } = await searchParams;
  const { data } = await createSupabaseAdminClient().from("corporate_insurance_policies").select("*").order("ends_on", { ascending: false });
  const policies = (data ?? []) as Policy[];
  const today = new Date().toISOString().slice(0, 10);
  const m = (c: number | null) => (c == null ? "—" : formatCad(c, "en-CA"));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Corporate insurance register</h1>
        <p className="text-sm text-zinc-600">The platform&apos;s own policies. Recording a policy here changes nothing customers see: no order is called insured unless a licensed provider confirms cover for that order.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      {policies.length === 0 ? <p className="text-zinc-600">No policies recorded.</p> : (
        <ul className="flex flex-col gap-3">
          {policies.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
              <p><span className="font-medium">{COVERAGE[p.coverage]}</span> · {p.insurer}{p.broker ? ` via ${p.broker}` : ""} · {p.policy_number} · <span className={p.ends_on < today ? "text-danger" : p.starts_on > today ? "text-warn" : "text-kelp"}>{p.ends_on < today ? "expired" : p.starts_on > today ? "not started" : "in force"}</span></p>
              <p className="text-zinc-600">{p.starts_on} to {p.ends_on} · per occurrence {m(p.limit_per_occurrence_cents)} · aggregate {m(p.aggregate_limit_cents)} · deductible {m(p.deductible_cents)}{p.covers_platform_users ? " · policy wording says it extends to platform users" : ""}</p>
              {p.description ? <p>{p.description}</p> : null}
              {p.notes ? <p className="text-zinc-500">{p.notes}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <form action={savePolicyAction} className="text-sm">
        <h2 className="mb-3 text-lg font-semibold">Add a policy</h2>
        <FormSteps accent="ink" saveKey="corporate-policy:new"
          steps={[
            { title: "Policy", hint: "Copy these from the policy declarations page." },
            { title: "Limits and dates", hint: "In dollars. Leave a limit empty if it doesn't apply." },
            { title: "Coverage notes", hint: "Only tick 'extends to platform users' once the broker has confirmed it in writing." },
          ]}
          submit={<button type="submit" className={buttonClass}>Save policy</button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-medium">Insurer<input name="insurer" required minLength={2} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Broker (optional)<input name="broker" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Policy number<input name="policy_number" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Coverage<select name="coverage" className={inputClass}>{Object.entries(COVERAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-medium">Starts<input name="starts_on" type="date" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Ends<input name="ends_on" type="date" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Limit per occurrence, $<input name="limit" inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Aggregate limit, $<input name="aggregate" inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Deductible, $<input name="deductible" inputMode="decimal" className={inputClass} /></label>
          </div>
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 font-medium">What it covers<textarea name="description" rows={4} maxLength={1000} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">Notes<textarea name="notes" rows={3} maxLength={2000} className={inputClass} /></label>
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" name="covers_platform_users" className="size-4" /> Wording extends to platform users (confirmed with the broker)</label>
          </div>
        </FormSteps>
      </form>
    </div>
  );
}

export default function CorporateInsurancePage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Register searchParams={searchParams} /></Suspense>
    </main>
  );
}
