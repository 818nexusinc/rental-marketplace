import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { listReviewsForStaff } from "@/modules/reviews/reviews";
import { stars } from "@/modules/reviews/schema";
import { SetupProblem } from "../setup-problem";
import { moderateAction } from "./actions";

export const metadata = { title: "Reviews", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = { hidden: "Review hidden.", restored: "Review restored.", reason_required: "Give a reason for hiding it.",
  failed: "That didn't work. Please try again.", not_allowed: "Your staff role can't moderate reviews." };

async function Queue({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/reviews");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) return <p className="text-zinc-600">Your staff role can&apos;t moderate reviews.</p>;
  const { notice } = await searchParams;
  const reviews = await listReviewsForStaff();
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Reviews</h1>
        <p className="text-sm text-zinc-600">Reported reviews first. Hide a review only when it breaks the rules: abuse or threats, private details (addresses, phone numbers), or not about a real order. Low ratings alone are not a reason.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      {reviews.length === 0 ? <p className="text-zinc-600">No reviews yet.</p> : (
        <ul className="flex flex-col gap-3">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 text-sm">
              <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium">{r.organizations?.display_name}</span>
                <span className="text-zinc-600"> · {new Date(r.created_at).toLocaleDateString("en-CA", { timeZone: "America/Moncton" })}{r.item_title ? ` · ${r.item_title}` : ""}</span>
                {r.status === "hidden" ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">Hidden: {r.hidden_reason}</span> : null}</p>
              {r.reported_at ? <p className="rounded bg-amber-50 p-2 text-amber-900">Reported by the store: {r.report_reason}</p> : null}
              {r.body ? <p className="whitespace-pre-line text-zinc-800">{r.body}</p> : null}
              {r.vendor_reply ? <p className="text-zinc-600">Store&apos;s reply: {r.vendor_reply}</p> : null}
              <form action={moderateAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="reviewId" value={r.id} />
                {r.status === "published" ? (<>
                  <input type="hidden" name="hide" value="1" />
                  <input name="reason" required maxLength={500} placeholder="Reason (shown to the store)" className={`${inputClass} max-w-sm`} />
                  <button type="submit" className="rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">Hide</button>
                </>) : <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-medium">Restore</button>}
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminReviewsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Queue searchParams={searchParams} /></Suspense>
    </main>
  );
}
