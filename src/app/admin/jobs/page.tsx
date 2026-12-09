import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { MIN_SECRET_LENGTH } from "@/modules/jobs/auth";
import { SetupProblem } from "../setup-problem";

export const metadata = { title: "Scheduled jobs", robots: { index: false } };

const JOBS = {
  housekeeping: "Every hour: expires unanswered requests, settles abandoned checkouts with Stripe, frees giveaways not picked up in 14 days, expires lapsed insurance certificates.",
  reminders: "Every day at 10:00 Atlantic: pick-up and return reminders for today and tomorrow.",
} as const;

async function Runs() {
  const { roles } = await requireStaff("/admin/jobs");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["support", "admin", "super_admin"])) return <p className="text-zinc-600">Your staff role can&apos;t see scheduled jobs.</p>;
  const { data, error } = await createSupabaseAdminClient().from("housekeeping_runs")
    .select("id, job, started_at, finished_at, result, error").order("started_at", { ascending: false }).limit(60);
  if (error) return <SetupProblem detail={error.message} />;
  const configured = (process.env.CRON_SECRET ?? "").length >= MIN_SECRET_LENGTH;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Scheduled jobs</h1>
        <p className="text-sm text-zinc-600">
          {configured ? "Jobs are on. Vercel runs them on the schedule below (production only)."
            : "Jobs are off: set CRON_SECRET (any random string of 24+ characters) in Vercel and redeploy production."}
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm text-zinc-600">
          {Object.entries(JOBS).map(([k, v]) => <li key={k}><span className="font-medium text-zinc-900">{k}</span>: {v}</li>)}
        </ul>
      </header>
      {(data ?? []).length === 0 ? <p className="text-zinc-600">No runs yet.</p> : (
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((r) => (
            <li key={r.id as number} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.error ? "bg-red-50 text-red-900" : r.finished_at ? "bg-emerald-50 text-emerald-900" : "bg-zinc-100 text-zinc-700"}`}>
                  {r.error ? "problem" : r.finished_at ? "done" : "running"}
                </span>
                <span className="font-medium text-zinc-900">{r.job as string}</span>
                <span className="text-zinc-600">{new Date(r.started_at as string).toLocaleString("en-CA", { timeZone: "America/Moncton" })}</span>
              </div>
              <code className="break-all text-xs text-zinc-600">{JSON.stringify(r.result)}</code>
              {r.error ? <p className="text-xs text-red-800">{r.error as string}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Runs /></Suspense>
    </main>
  );
}
