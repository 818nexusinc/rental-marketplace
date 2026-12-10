import { io } from "next/cache";
import { buttonClass } from "@/components/form";
import { getSaleStock } from "@/modules/booking/availability";
import { MAX_OPEN_CLAIMS } from "@/modules/booking/giveaways";
import type { Locale } from "@/modules/sharing/format";
import type { PublicListing } from "@/modules/sharing/queries";
import { claimFree } from "./actions";

const CLAIM_ERRORS: Record<string, { en: string; fr: string }> = {
  email_unconfirmed: { en: "Confirm your email first, using the link we sent you.", fr: "Confirmez d'abord votre courriel avec le lien envoyé." },
  insufficient_inventory: { en: "Someone just claimed the last one.", fr: "Quelqu'un vient de réserver le dernier." },
  already_claimed: { en: "You've already claimed this item. See it in your orders.", fr: "Vous avez déjà réservé cet article. Voyez-le dans vos commandes." },
  too_many_claims: {
    en: `You can hold up to ${MAX_OPEN_CLAIMS} giveaways at a time. Pick one up or cancel a claim first.`,
    fr: `Vous pouvez réserver jusqu'à ${MAX_OPEN_CLAIMS} articles gratuits à la fois. Récupérez-en un ou annulez une réservation d'abord.`,
  },
  own_listing: { en: "This is your own giveaway.", fr: "C'est votre propre article à donner." },
  listing_unavailable: { en: "This giveaway isn't available any more.", fr: "Cet article à donner n'est plus disponible." },
  verification_required: { en: "Verify your account to claim giveaways.", fr: "Vérifiez votre compte pour réserver des articles gratuits." },
  failed: { en: "Something went wrong. Please try again.", fr: "Un problème est survenu. Veuillez réessayer." },
};

/** Free giveaway: one "Claim it" button, pick-up only. */
export async function GiveawayBox({ listing, locale, lang, claimError }: {
  listing: PublicListing; locale: Locale; lang: string | null; claimError?: string;
}) {
  const fr = locale === "fr-CA";
  await io(); // stock is per request, never part of the cached shell
  const stock = await getSaleStock(listing.share_code);

  return (
    <section aria-labelledby="claim" className="theme-give flex flex-col gap-3 rounded-2xl border border-line border-t-4 border-t-accent bg-give-soft p-5 shadow-card">
      <h2 id="claim" className="text-xl font-semibold text-ink">{fr ? "Gratuit : à donner" : "Free: giveaway"}</h2>
      <p className="text-sm text-zinc-700">
        {fr
          ? "Le propriétaire fait du ménage. Réservez-le gratuitement et récupérez-le sur place : moins de déchets, plus de place."
          : "The owner is decluttering. Claim it for free and pick it up: less waste, more space."}
      </p>

      {claimError ? (
        <p role="alert" className="text-sm text-red-700">{(CLAIM_ERRORS[claimError] ?? CLAIM_ERRORS.failed)[fr ? "fr" : "en"]}</p>
      ) : null}

      {stock == null ? (
        <p className="text-sm text-zinc-600">{fr ? "Les réservations arrivent bientôt." : "Claiming opens soon."}</p>
      ) : stock < 1 ? (
        <p className="text-sm font-medium text-zinc-700">{fr ? "Déjà réservé. Revenez plus tard, il pourrait se libérer." : "Already claimed. Check back: it may become free again."}</p>
      ) : (
        <form action={claimFree} className="flex flex-col gap-2">
          <input type="hidden" name="code" value={listing.share_code} />
          {lang ? <input type="hidden" name="lang" value={lang} /> : null}
          <button type="submit" className={buttonClass}>{fr ? "Je le prends (gratuit)" : "Claim it (free)"}</button>
          <p className="text-sm text-zinc-600">
            {fr
              ? `Un article par personne, ${MAX_OPEN_CLAIMS} réservations à la fois au maximum. Ne réservez que ce que vous viendrez chercher.`
              : `One per person, up to ${MAX_OPEN_CLAIMS} claims at a time. Only claim what you'll pick up.`}
          </p>
        </form>
      )}
    </section>
  );
}
