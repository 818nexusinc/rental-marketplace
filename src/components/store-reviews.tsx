import { getStoreRating, getStoreReviews } from "@/modules/reviews/reviews";
import { ratingLabel, stars } from "@/modules/reviews/schema";
import { getStoreReliability, getStoreTrackRecord } from "@/modules/trust/track-record";
import { reliabilityLines, storeTrackLabel } from "@/modules/trust/track-record-format";

/** "12 completed orders · On the platform since December 2026" plus reliability lines, from order records only. */
export async function TrackRecord({ handle, shareCode, fr }: { handle?: string; shareCode?: string; fr: boolean }) {
  const [r, rel] = await Promise.all([getStoreTrackRecord({ handle, shareCode }), getStoreReliability({ handle, shareCode })]);
  if (!r) return null;
  const lines = rel ? reliabilityLines(rel, fr) : [];
  return (
    <div className="flex flex-col gap-0.5 text-sm text-zinc-600">
      <p>{storeTrackLabel(r.completed, r.since, fr)}</p>
      {lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  );
}

/** "★★★★☆ 4.3 (12)" next to a store name; nothing until the store has a review. */
export async function RatingBadge({ handle, shareCode, fr }: { handle?: string; shareCode?: string; fr: boolean }) {
  const r = await getStoreRating({ handle, shareCode });
  if (!r) return null;
  return (
    <span className="inline-flex items-center gap-1 text-sm text-zinc-700">
      <span aria-hidden className="text-lg text-give [-webkit-text-stroke:1px_var(--color-ink)]">{stars(r.average)}</span>
      <span className="sr-only">{ratingLabel(r.average, r.count, fr)}</span>
      <span aria-hidden className="font-semibold text-ink">{r.average.toFixed(1)} <span className="font-normal text-zinc-600">({r.count})</span></span>
    </span>
  );
}

/** Public reviews on a store page. Names are first name + initial; hidden reviews never show. */
export async function StoreReviews({ handle, fr }: { handle: string; fr: boolean }) {
  const [rating, reviews] = await Promise.all([getStoreRating({ handle }), getStoreReviews(handle)]);
  const day = (iso: string) => new Date(iso).toLocaleDateString(fr ? "fr-CA" : "en-CA", { year: "numeric", month: "long", timeZone: "America/Moncton" });
  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-4">
      <h2 id="reviews" className="text-2xl font-semibold text-ink sm:text-3xl">{fr ? "Avis des clients" : "Customer reviews"}</h2>
      {rating ? <p className="text-zinc-700"><span aria-hidden className="text-xl text-give [-webkit-text-stroke:1px_var(--color-ink)]">{stars(rating.average)} </span>{ratingLabel(rating.average, rating.count, fr)}</p> : null}
      {reviews.length === 0 ? (
        <p className="text-zinc-600">{fr ? "Pas encore d'avis. Seuls les clients ayant terminé une commande peuvent en laisser un." : "No reviews yet. Only customers who completed an order can leave one."}</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
              <p className="text-sm"><span aria-hidden className="text-give [-webkit-text-stroke:1px_var(--color-ink)]">{stars(r.rating)}</span>
                <span className="sr-only">{fr ? `${r.rating} sur 5` : `${r.rating} out of 5`}</span>
                <span className="ml-2 text-zinc-600">{r.author ?? (fr ? "Un client" : "A customer")} · {day(r.created_at)}{r.item_title ? ` · ${r.item_title}` : ""}</span></p>
              {r.body ? <p className="whitespace-pre-line text-zinc-800">{r.body}</p> : null}
              {r.vendor_reply ? <p className="rounded-2xl bg-fog p-3 text-sm text-zinc-700"><span className="font-medium">{fr ? "Réponse de la boutique : " : "Store's reply: "}</span>{r.vendor_reply}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-zinc-600">{fr ? "Avis vérifiés : un avis par commande terminée." : "Verified reviews: one per completed order."}</p>
    </section>
  );
}
