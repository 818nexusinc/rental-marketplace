import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { listStoreReviews } from "@/modules/reviews/reviews";
import { stars } from "@/modules/reviews/schema";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { replyAction, reportAction } from "./actions";

export const metadata = { title: "Reviews" };

type SP = Promise<{ store?: string; notice?: string }>;

const NOTICES: Record<string, string> = {
  replied: "Reply posted.", reply_invalid: "Write a reply of up to 1,000 characters.", reply_failed: "Your reply didn't post. You can reply once per review.",
  reported: "Thanks. Our team will look at it.", report_invalid: "Say why you're reporting it.", report_failed: "The report didn't go through. Please try again.",
};

async function Reviews({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/reviews");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const reviews = await listStoreReviews(store.id);
  const canReply = canManageListings(store.role);
  const published = reviews.filter((r) => r.status === "published");
  const avg = published.length ? published.reduce((s, r) => s + r.rating, 0) / published.length : null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Reviews</h1>
        <p className="text-zinc-700">
          Customers can review your store once per completed order, within 60 days. You can reply once, publicly. If a review breaks the
          rules (abuse, private details, not about a real order), report it and our team will look at it. Reviews can&apos;t be bought, edited or removed by stores.
        </p>
        {avg != null ? <p className="text-zinc-900"><span className="text-amber-500">{stars(avg)}</span> {avg.toFixed(1)} out of 5 from {published.length} review{published.length === 1 ? "" : "s"}</p> : null}
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm text-zinc-800">{NOTICES[notice]}</p> : null}
      {reviews.length === 0 ? <p className="text-zinc-600">No reviews yet. Customers are invited to review after an order is complete.</p> : (
        <ul className="flex flex-col gap-3">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
              <p className="text-sm"><span className="text-amber-500">{stars(r.rating)}</span>
                <span className="ml-2 text-zinc-600">{new Date(r.created_at).toLocaleDateString("en-CA", { timeZone: "America/Moncton" })}{r.item_title ? ` · ${r.item_title}` : ""}</span>
                {r.status === "hidden" ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">Hidden by our team{r.hidden_reason ? `: ${r.hidden_reason}` : ""}</span> : null}
                {r.reported_at && r.status !== "hidden" ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-900">Reported</span> : null}</p>
              {r.body ? <p className="whitespace-pre-line text-zinc-800">{r.body}</p> : null}
              {r.vendor_reply ? <p className="rounded bg-zinc-50 p-2 text-sm text-zinc-700"><span className="font-medium">Your reply: </span>{r.vendor_reply}</p>
                : canReply && r.status === "published" ? (
                  <form action={replyAction} className="flex flex-col gap-2">
                    <input type="hidden" name="store" value={store.id} />
                    <input type="hidden" name="reviewId" value={r.id} />
                    <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">Public reply
                      <textarea name="reply" rows={2} maxLength={1000} required className={inputClass} />
                    </label>
                    <button type="submit" className={`${buttonClass} w-fit`}>Post reply</button>
                  </form>
                ) : null}
              {!r.reported_at && r.status === "published" ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-zinc-600">Report this review</summary>
                  <form action={reportAction} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="store" value={store.id} />
                    <input type="hidden" name="reviewId" value={r.id} />
                    <input name="reason" maxLength={500} required placeholder="Why does it break the rules?" className={inputClass} />
                    <button type="submit" className="w-fit rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium">Send report</button>
                  </form>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ReviewsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Reviews searchParams={searchParams} /></Suspense>
    </main>
  );
}
