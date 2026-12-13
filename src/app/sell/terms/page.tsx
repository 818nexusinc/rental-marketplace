import Link from "next/link";
import { FormDraft } from "@/components/form-draft";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { getStoreAgreements, getStoreChecklists } from "@/modules/booking/store-terms";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { checklistAction, publishAgreementAction, withdrawAgreementAction } from "./actions";

export const generateMetadata = localTitle("Rental terms and checklists", "Conditions et listes de vérification");

type SP = Promise<{ store?: string; notice?: string }>;

const NOTICES: Record<string, [string, string]> = {
  published: ["Published. Renters sign this version when they book from now on.", "Publié. Les locataires signent cette version à partir de maintenant."],
  withdrawn: ["Terms withdrawn. Renters no longer sign anything extra.", "Conditions retirées. Les locataires ne signent plus rien de plus."],
  checklist_saved: ["Checklist saved.", "Liste enregistrée."],
  too_short: ["Give the terms a title and at least a few sentences.", "Donnez un titre et au moins quelques phrases."],
  owner_only: ["Only the store's owner can publish rental terms.", "Seul le propriétaire peut publier des conditions."],
  not_allowed: ["Only the owner or a manager can change checklists.", "Seuls le propriétaire ou un gestionnaire peuvent modifier les listes."],
  contact_blocked: ["Not saved: remove phone numbers, emails, links and payment outside the app.", "Non enregistré : retirez les numéros, courriels, liens et paiements hors de l'application."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

async function Terms({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/terms");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const isOwner = store.role === "owner";
  const canEdit = canManageListings(store.role);
  const [agreements, checklists] = await Promise.all([getStoreAgreements(store.id), getStoreChecklists(store.id)]);
  const current = agreements.find((a) => a.is_current) ?? null;
  const card = "flex flex-col gap-3 rounded-xl border border-line p-4 text-sm";

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Rental terms and checklists", "Conditions et listes de vérification")}</h1>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}

      <section className={card} aria-labelledby="agreement">
        <h2 id="agreement" className="text-lg font-semibold">{t("Your rental agreement", "Votre contrat de location")}</h2>
        <p className="text-zinc-600">{t("Renters read and sign it (tick + typed name) before they pay. Each signature keeps the exact version they signed. This is your store's own document: have a lawyer review it. We don't check or approve it.",
          "Les locataires le lisent et le signent (case + nom tapé) avant de payer. Chaque signature garde la version exacte signée. C'est le document de votre boutique : faites-le réviser par un avocat. Nous ne le vérifions ni ne l'approuvons pas.")}</p>
        {current ? <p className="font-medium">{t(`Current: version ${current.version}, signed ${current.signatures} time(s).`, `Actuel : version ${current.version}, signé ${current.signatures} fois.`)}</p> : <p className="text-zinc-600">{t("No agreement yet: renters only accept the platform's terms.", "Aucun contrat : les locataires acceptent seulement les conditions de la plateforme.")}</p>}
        {isOwner ? (
          <form action={publishAgreementAction} className="flex flex-col gap-2">
            <input type="hidden" name="organizationId" value={store.id} />
            <label className="flex flex-col gap-1 font-medium">{t("Title", "Titre")}<input name="title" required maxLength={120} defaultValue={current?.title ?? t("Rental agreement", "Contrat de location")} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Terms", "Conditions")}
              <textarea name="body" required minLength={50} maxLength={20000} rows={10} defaultValue={current?.body ?? ""} className={inputClass}
                placeholder={t("e.g. Care and use, what counts as damage, cleaning, late returns, who may use the item, liability waiver…", "p. ex. Entretien et usage, ce qui compte comme dommage, nettoyage, retards, qui peut utiliser l'article, renonciation…")} /></label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="submit" className={buttonClass}>{current ? t("Publish as a new version", "Publier une nouvelle version") : t("Publish", "Publier")}</button>
              <FormDraft storageKey={`store-terms:${store.id}`} fr={fr} />
            </div>
          </form>
        ) : <p className="text-zinc-500">{t("Only the owner can change it.", "Seul le propriétaire peut le modifier.")}</p>}
        {isOwner && current ? (
          <form action={withdrawAgreementAction}><input type="hidden" name="organizationId" value={store.id} />
            <button type="submit" className="text-sm font-semibold text-red-700 underline">{t("Stop asking renters to sign", "Ne plus demander de signature")}</button></form>
        ) : null}
        {agreements.length > 1 ? (
          <details><summary className="cursor-pointer text-zinc-600">{t("Earlier versions", "Versions précédentes")}</summary>
            <ul className="mt-2 flex flex-col gap-1">{agreements.filter((a) => !a.is_current).map((a) => <li key={a.id}>v{a.version} · {a.created_at.slice(0, 10)} · {t(`${a.signatures} signature(s)`, `${a.signatures} signature(s)`)}</li>)}</ul>
          </details>
        ) : null}
      </section>

      {(["pickup", "return"] as const).map((stage) => (
        <form key={stage} action={checklistAction} className={card}>
          <input type="hidden" name="organizationId" value={store.id} />
          <input type="hidden" name="stage" value={stage} />
          <h2 className="text-lg font-semibold">{stage === "pickup" ? t("Pick-up checklist", "Liste à la prise en charge") : t("Return checklist", "Liste au retour")}</h2>
          <p className="text-zinc-600">{stage === "pickup"
            ? t("Your team ticks each line before handing an item over. One per line, up to 20.", "Votre équipe coche chaque ligne avant de remettre un article. Une par ligne, 20 maximum.")
            : t("Your team ticks each line when an item comes back; anything not ticked is saved with the return.", "Votre équipe coche chaque ligne au retour; ce qui n'est pas coché est enregistré avec le retour.")}</p>
          <textarea name="items" rows={6} disabled={!canEdit} defaultValue={checklists[stage].join("\n")} className={inputClass}
            placeholder={stage === "pickup" ? t("Battery charged\nAll parts in the case\nPhotos taken", "Batterie chargée\nToutes les pièces dans l'étui\nPhotos prises") : t("All parts returned\nNo new damage\nCleaned", "Toutes les pièces rapportées\nAucun nouveau dommage\nNettoyé")} />
          {canEdit ? <button type="submit" className={`${buttonClass} self-start`}>{t("Save checklist", "Enregistrer la liste")}</button> : null}
        </form>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Terms searchParams={searchParams} /></Suspense>
    </main>
  );
}
