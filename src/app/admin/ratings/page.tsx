import Link from "next/link";
import { Suspense } from "react";
import { inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { stars } from "@/modules/reviews/schema";
import { listCustomerRatingsForStaff } from "@/modules/trust/rating-disputes";
import { SetupProblem } from "../setup-problem";
import { moderateRatingAction } from "./actions";

export const metadata = { title: "Customer ratings", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = { hidden: "Rating removed from the customer's average.", restored: "Rating restored.",
  reason_required: "Give a reason (the customer sees it).", failed: "That didn't work. Please try again.", not_allowed: "Your staff role can't moderate ratings." };
const when = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Moncton" });

async function Queue({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/ratings");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) return <p className="text-zinc-600">Your staff role can&apos;t moderate ratings.</p>;
  const { notice } = await searchParams;
  const ratings = await listCustomerRatingsForStaff(user.id);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">Staff</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Customer ratings</h1>
        <p className="text-sm text-zinc-600">Stores&apos; ratings of customers. Disputed ones first. Remove a rating only when it breaks the rules: abuse or threats, private details, or not about the order. A low rating alone is not a reason. Removed ratings stay on record but leave the average stores see.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      {ratings.length === 0 ? <p className="text-zinc-600">No ratings yet.</p> : (
        <ul className="flex flex-col gap-3">
          {ratings.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 text-sm">
              <p><span className="text-amber-500">{stars(r.rating)}</span> <span className="font-medium">{r.store_name}</span> rated <span className="font-medium">{r.customer_name ?? "a customer"}</span>
                <span className="text-zinc-600"> · {when(r.rated_at)} · <Link href={`/admin/orders/${r.order_number}`} className="underline">{r.order_number}</Link></span>
                {r.hidden ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">Removed: {r.hidden_reason}</span> : null}</p>
              {r.note ? <p className="whitespace-pre-line text-zinc-800">“{r.note}”</p> : null}
              {r.disputed_at ? <p className="rounded bg-amber-50 p-2 text-amber-900">Disputed by the customer on {when(r.disputed_at)}: {r.dispute_reason}</p> : null}
              <form action={moderateRatingAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="ratingId" value={r.id} />
                {!r.hidden ? (<>
                  <input type="hidden" name="hide" value="1" />
                  <input name="reason" required maxLength={500} placeholder="Reason (shown to the customer)" className={`${inputClass} max-w-sm`} />
                  <button type="submit" className="rounded-lg bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800">Remove</button>
                </>) : <button type="submit" className="rounded-lg border border-zinc-300 px-3 py-2 font-medium">Restore</button>}
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminRatingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Queue searchParams={searchParams} /></Suspense>
    </main>
  );
}
