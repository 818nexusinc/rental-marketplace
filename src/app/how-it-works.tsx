"use client";

import { useState } from "react";

type Way = "rent" | "buy" | "give";
type Step = { en: string; fr: string; body_en: string; body_fr: string };

// A real sequence for each way to trade, so the steps are numbered.
const STEPS: Record<Way, Step[]> = {
  rent: [
    { en: "Pick your dates", fr: "Choisissez vos dates", body_en: "Availability is live. You see the rent, deposit and HST before you pay.", body_fr: "Les disponibilités sont en direct. Vous voyez la location, le dépôt et la TVH avant de payer." },
    { en: "Pick it up and take photos", fr: "Récupérez et photographiez", body_en: "Both of you photograph its condition. The deposit is held on your card, not charged.", body_fr: "Vous photographiez tous les deux son état. Le dépôt est retenu sur votre carte, pas débité." },
    { en: "Bring it back", fr: "Rapportez-le", body_en: "The hold is released and the store is paid. Cancel before the store's cutoff (usually 48 hours) for a full refund.", body_fr: "La retenue est libérée et la boutique est payée. Annulez avant le délai de la boutique (habituellement 48 heures) pour un remboursement complet." },
  ],
  buy: [
    { en: "Buy it online", fr: "Achetez en ligne", body_en: "Pay securely by card. HST is shown before you pay.", body_fr: "Payez par carte en toute sécurité. La TVH est affichée avant de payer." },
    { en: "Pick up or get it delivered", fr: "Cueillette ou livraison", body_en: "Collect it from the store, or choose local delivery where the store offers it.", body_fr: "Récupérez-le à la boutique ou choisissez la livraison locale si elle est offerte." },
    { en: "The store is paid after", fr: "La boutique est payée ensuite", body_en: "The seller gets the money once you have the item. Then rate how it went.", body_fr: "Le vendeur reçoit l'argent une fois l'article entre vos mains. Puis évaluez l'échange." },
  ],
  give: [
    { en: "Claim it", fr: "Réservez-le", body_en: "Free items cost nothing. You can hold up to three claims at a time.", body_fr: "Les articles gratuits ne coûtent rien. Vous pouvez avoir jusqu'à trois réservations à la fois." },
    { en: "Agree a pick-up", fr: "Convenez de la cueillette", body_en: "Message the giver and pick a time. Unclaimed items go back on the shelf after 14 days.", body_fr: "Écrivez au donneur et choisissez un moment. Après 14 jours, l'article est remis en ligne." },
    { en: "Give it a second life", fr: "Donnez-lui une seconde vie", body_en: "Fewer things in the dump, more in use. Have something to give? List it for free.", body_fr: "Moins de déchets, plus d'objets utiles. Quelque chose à donner? Publiez-le gratuitement." },
  ],
};

const LABEL: Record<Way, { en: string; fr: string; mark: string }> = {
  rent: { en: "Rent", fr: "Louer", mark: "mark-rent" },
  buy: { en: "Buy", fr: "Acheter", mark: "mark-buy" },
  give: { en: "Give away", fr: "Donner", mark: "mark-give" },
};

export function HowItWorks({ fr }: { fr: boolean }) {
  const [way, setWay] = useState<Way>("rent");
  return (
    <div className="rounded-2xl bg-fog p-6 sm:p-8">
      <div role="tablist" aria-label={fr ? "Façon d'échanger" : "Way to trade"} className="inline-flex gap-1 rounded-xl border border-line bg-white p-1">
        {(Object.keys(LABEL) as Way[]).map((w) => (
          <button key={w} role="tab" id={`how-${w}`} aria-selected={way === w} aria-controls="how-panel" type="button" onClick={() => setWay(w)}
            className={`flex h-10 items-center gap-2 rounded-lg px-4 text-[15px] font-semibold transition-colors ${way === w ? "bg-ink text-white" : "text-zinc-600 hover:bg-fog"}`}>
            <span className={`mark ${LABEL[w].mark}`} aria-hidden="true" />{fr ? LABEL[w].fr : LABEL[w].en}
          </button>
        ))}
      </div>
      <ol id="how-panel" role="tabpanel" aria-labelledby={`how-${way}`} key={way} className="mt-8 grid gap-8 md:grid-cols-3">
        {STEPS[way].map((s, i) => (
          <li key={s.en} className="enter flex flex-col gap-2" style={{ animationDelay: `${i * 60}ms` }}>
            <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
            <h3 className="mt-2 text-lg font-semibold">{fr ? s.fr : s.en}</h3>
            <p className="text-zinc-600">{fr ? s.body_fr : s.body_en}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
