import Link from "next/link";
import { FormSteps } from "@/components/form-steps";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { saveDetailsAction, saveLogoAction, saveSignupAnswersAction } from "./actions";
import { publicStorageUrl } from "@/lib/supabase/public";

export const generateMetadata = localTitle("Store details", "Détails de la boutique");

type SP = Promise<{ store?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  contact_blocked: ["Not saved: your store name and description can't include phone numbers, emails, links or payment outside the app.", "Non enregistré : le nom et la description de la boutique ne peuvent pas contenir de numéros, courriels, liens ni paiements hors de l'application."],
  saved: ["Saved.", "Enregistré."],
  saved_moved: ["Saved. Your new pick-up address will show on the map once it's been checked. Tell customers with upcoming pick-ups in your messages.",
    "Enregistré. Votre nouvelle adresse apparaîtra sur la carte une fois vérifiée. Prévenez les clients qui ont une cueillette prévue par message."],
  display_name_required: ["Enter a store name (2 to 80 characters).", "Entrez un nom de boutique (2 à 80 caractères)."],
  region_not_open: ["The pilot is open in New Brunswick only (postal codes starting with E).", "Le projet pilote est offert au Nouveau-Brunswick seulement (codes postaux commençant par E)."],
  address_required: ["Enter the street address and town.", "Entrez l'adresse et la ville."],
  not_allowed: ["Only the owner or a manager can change store details.", "Seuls le propriétaire ou un gestionnaire peuvent modifier la boutique."],
  failed: ["That didn't save. Please try again.", "Cela n'a pas été enregistré. Veuillez réessayer."],
  logo_saved: ["Logo updated.", "Logo mis à jour."],
  logo_missing: ["Choose an image first.", "Choisissez d'abord une image."],
  logo_too_big: ["Use an image under 1 MB.", "Utilisez une image de moins de 1 Mo."],
  logo_type: ["Use a JPG, PNG or WebP image.", "Utilisez une image JPG, PNG ou WebP."],
};

async function Settings({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/settings");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const db = await createSupabaseServerClient();
  const [{ data: org }, { data: loc }] = await Promise.all([
    db.from("organizations").select("display_name, bio, logo_path").eq("id", store.id).maybeSingle(),
    db.from("fulfilment_locations").select("addresses(line1, line2, city, postal_code, validation_status)").eq("organization_id", store.id).eq("is_active", true).order("created_at").limit(1).maybeSingle(),
  ]);
  const a = (loc as unknown as { addresses: { line1: string; line2: string | null; city: string; postal_code: string; validation_status: string } | null } | null)?.addresses;
  const can = canManageListings(store.role);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Store details", "Détails de la boutique")}</h1>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      {can ? (
        <form action={saveLogoAction} className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-4 text-sm">
          <input type="hidden" name="organizationId" value={store.id} />
          {org?.logo_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage
            <img src={publicStorageUrl(org.logo_path, "vendor-logos")} alt="" className="h-16 w-16 rounded-xl border border-line object-cover" />
          ) : <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-xl bg-ink text-2xl font-semibold text-white">{(org?.display_name ?? "?").charAt(0).toUpperCase()}</span>}
          <label className="flex flex-col gap-1 font-medium">{t("Store logo (square, under 1 MB)", "Logo (carré, moins de 1 Mo)")}
            <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" />
          </label>
          <button type="submit" className="rounded-lg border border-line-strong px-3 py-2 font-medium">{t("Upload", "Téléverser")}</button>
          {org?.logo_path ? <button type="submit" name="remove" value="1" className="rounded-lg px-3 py-2 font-medium text-danger">{t("Remove", "Retirer")}</button> : null}
        </form>
      ) : null}
      <form action={saveDetailsAction}>
        <input type="hidden" name="organizationId" value={store.id} />
        <FormSteps fr={fr} accent="ink" saveKey={`store-details:${store.id}`}
          steps={[
            { title: t("About your store", "À propos de votre boutique"), hint: t("The name and description on your store page.", "Le nom et la description sur votre page.") },
            { title: t("Pick-up address", "Adresse de cueillette"), hint: t("Customers see only your town until they book; search shows distance, never the address.", "Les clients ne voient que votre ville avant de réserver; la recherche montre la distance, jamais l'adresse.") },
          ]}
          submit={can ? <button type="submit" className={buttonClass}>{t("Save", "Enregistrer")}</button> : <span className="text-sm text-zinc-500">{t("Only the owner or a manager can change these.", "Seuls le propriétaire ou un gestionnaire peuvent les modifier.")}</span>}>
          <fieldset disabled={!can} className="flex min-w-0 flex-col gap-4">
            <label className="flex flex-col gap-1 text-sm font-medium">{t("Store name", "Nom de la boutique")}
              <input name="displayName" required minLength={2} maxLength={80} defaultValue={org?.display_name ?? ""} className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">{t("About your store (shown on your store page)", "À propos (affiché sur votre page)")}
              <textarea name="bio" maxLength={500} rows={5} defaultValue={org?.bio ?? ""} className={inputClass} />
              <span className="text-xs font-normal text-zinc-500">{t("Up to 500 characters. No phone numbers, emails or links.", "Jusqu'à 500 caractères. Sans numéro, courriel ni lien.")}</span>
            </label>
          </fieldset>
          <fieldset disabled={!can} className="flex min-w-0 flex-col gap-4">
            <p className="text-sm text-zinc-600">{a?.validation_status === "validated" ? t("Your address is on the map.", "Votre adresse est sur la carte.") : t("Your address isn't on the map yet.", "Votre adresse n'est pas encore sur la carte.")}</p>
            <label className="flex flex-col gap-1 text-sm font-medium">{t("Street address", "Adresse")}
              <input name="line1" required maxLength={200} defaultValue={a?.line1 ?? ""} autoComplete="address-line1" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">{t("Unit (optional)", "Unité (facultatif)")}
              <input name="line2" maxLength={200} defaultValue={a?.line2 ?? ""} autoComplete="address-line2" className={inputClass} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-medium">{t("Town or city", "Ville")}
                <input name="city" required maxLength={100} defaultValue={a?.city ?? ""} autoComplete="address-level2" className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">{t("Postal code", "Code postal")}
                <input name="postalCode" required maxLength={7} defaultValue={a?.postal_code ?? ""} autoComplete="postal-code" className={inputClass} />
              </label>
            </div>
          </fieldset>
        </FormSteps>
      </form>
      <StoreExtras organizationId={store.id} fr={fr} can={can} />
    </div>
  );
}

type Question = { id: string; label_en: string; label_fr: string; kind: string; options: string[]; required: boolean };

/** Sign-up questions, the store's plan, and every time support staff looked at the store (0071). */
async function StoreExtras({ organizationId, fr, can }: { organizationId: string; fr: boolean; can: boolean }) {
  const t = translator(fr);
  const db = await createSupabaseServerClient();
  const [questions, answers, views, org] = await Promise.all([
    db.from("signup_questions").select("id, label_en, label_fr, kind, options, required").eq("is_active", true).order("sort").then((r) => (r.data ?? []) as Question[]),
    db.from("store_signup_answers").select("question_id, answer").eq("organization_id", organizationId).then((r) => new Map((r.data ?? []).map((a) => [a.question_id as string, a.answer as string]))),
    db.from("staff_support_views").select("id, reason, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(20).then((r) => r.data ?? []),
    db.from("organizations").select("store_plans(name_en, name_fr, commission_bps, max_listings)").eq("id", organizationId).maybeSingle().then((r) => r.data),
  ]);
  const plan = (org?.store_plans ?? null) as unknown as { name_en: string; name_fr: string; commission_bps: number | null; max_listings: number | null } | null;
  return (
    <>
      {plan ? (
        <section className="rounded-2xl border border-line p-4 text-sm">
          <h2 className="mb-1 font-semibold">{t("Your plan", "Votre forfait")}: {fr ? plan.name_fr : plan.name_en}</h2>
          <p className="text-zinc-600">
            {plan.commission_bps != null ? t(`Commission ${plan.commission_bps / 100}%.`, `Commission de ${plan.commission_bps / 100} %.`) : null}{" "}
            {plan.max_listings ? t(`Up to ${plan.max_listings} live listings.`, `Jusqu'à ${plan.max_listings} annonces en ligne.`) : null}{" "}
            {t("No monthly charge.", "Aucuns frais mensuels.")}
          </p>
        </section>
      ) : null}
      {questions.length ? (
        <form action={saveSignupAnswersAction} className="flex flex-col gap-3 rounded-2xl border border-line p-4 text-sm">
          <input type="hidden" name="organizationId" value={organizationId} />
          <h2 className="font-semibold">{t("About your store", "À propos de votre boutique")}</h2>
          <fieldset disabled={!can} className="flex flex-col gap-3">
            {questions.map((q) => {
              const label = fr ? q.label_fr : q.label_en;
              const v = answers.get(q.id) ?? "";
              return (
                <label key={q.id} className="flex flex-col gap-1">
                  <span>{label}{q.required ? " *" : ""}</span>
                  {q.kind === "select" ? (
                    <select name={`q_${q.id}`} defaultValue={v} required={q.required} className={inputClass}><option value="">—</option>{q.options.map((o) => <option key={o}>{o}</option>)}</select>
                  ) : q.kind === "checkbox" ? (
                    <select name={`q_${q.id}`} defaultValue={v} required={q.required} className={inputClass}><option value="">—</option><option value="yes">{t("Yes", "Oui")}</option><option value="no">{t("No", "Non")}</option></select>
                  ) : (
                    <input name={`q_${q.id}`} defaultValue={v} required={q.required} maxLength={1000} className={inputClass} />
                  )}
                </label>
              );
            })}
            {can ? <button type="submit" className={`${buttonClass} self-start`}>{t("Save answers", "Enregistrer")}</button> : null}
          </fieldset>
        </form>
      ) : null}
      <section className="rounded-2xl border border-line p-4 text-sm">
        <h2 className="mb-1 font-semibold">{t("Support visits", "Visites du soutien")}</h2>
        <p className="mb-2 text-zinc-600">{t("Our support team can look at your store (read-only) to help you. Every look is listed here with the reason.",
          "Notre équipe de soutien peut consulter votre boutique (lecture seule) pour vous aider. Chaque consultation est listée ici avec la raison.")}</p>
        {views.length === 0 ? <p className="text-zinc-500">{t("None yet.", "Aucune pour l'instant.")}</p> : (
          <ul className="flex flex-col gap-1">{views.map((v) => <li key={v.id}>{String(v.created_at).slice(0, 16).replace("T", " ")} · {v.reason}</li>)}</ul>
        )}
      </section>
    </>
  );
}

export default function SettingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Settings searchParams={searchParams} /></Suspense>
    </main>
  );
}
