"use client";

import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { REVIEW_ERRORS } from "@/modules/reviews/schema";
import { submitReviewAction, type ReviewFormState } from "./actions";

export function ReviewForm({ orderNumber, storeName, fr }: { orderNumber: string; storeName: string; fr: boolean }) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(submitReviewAction, {});
  const [rating, setRating] = useState(0);
  if (state.done) return <p className="text-sm text-emerald-800">{fr ? "Merci pour votre avis!" : "Thanks for your review!"}</p>;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="order" value={orderNumber} />
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium text-zinc-900">{fr ? `Votre note pour ${storeName}` : `Your rating for ${storeName}`}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer text-2xl leading-none text-amber-500">
              <input type="radio" name="rating" value={n} className="sr-only" checked={rating === n} onChange={() => setRating(n)} required />
              <span aria-hidden>{n <= rating ? "★" : "☆"}</span>
              <span className="sr-only">{fr ? `${n} sur 5` : `${n} out of 5`}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-900">
        {fr ? "Votre avis (facultatif)" : "Your review (optional)"}
        <textarea name="body" rows={3} maxLength={2000} className={inputClass}
          placeholder={fr ? "Comment ça s'est passé? Pas d'adresses ni de numéros de téléphone." : "How did it go? No addresses or phone numbers, please."} />
      </label>
      {state.error ? <p role="alert" className="text-sm text-red-700">{(REVIEW_ERRORS[state.error] ?? REVIEW_ERRORS.failed)[fr ? "fr" : "en"]}</p> : null}
      <button type="submit" disabled={pending || rating === 0} className={`${buttonClass} w-fit`}>{pending ? "…" : fr ? "Publier l'avis" : "Post review"}</button>
      <p className="text-xs text-zinc-500">{fr ? "Votre prénom et l'initiale de votre nom s'affichent avec l'avis." : "Your first name and last initial appear with the review."}</p>
    </form>
  );
}
