import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { saveDetailsAction, saveLogoAction } from "./actions";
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
      <form action={saveDetailsAction} className="flex flex-col gap-4">
        <input type="hidden" name="organizationId" value={store.id} />
        <fieldset disabled={!can} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Store name", "Nom de la boutique")}
            <input name="displayName" required minLength={2} maxLength={80} defaultValue={org?.display_name ?? ""} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">{t("About your store (shown on your store page)", "À propos (affiché sur votre page)")}
            <textarea name="bio" maxLength={500} rows={3} defaultValue={org?.bio ?? ""} className={inputClass} />
          </label>
          <h2 className="mt-2 font-semibold">{t("Pick-up address", "Adresse de cueillette")}</h2>
          <p className="-mt-2 text-sm text-zinc-600">{t("Customers see only your town until they book. Only your distance is shown in search, never the address.",
            "Les clients ne voient que votre ville avant de réserver. Seule la distance est affichée dans la recherche, jamais l'adresse.")}
            {a?.validation_status === "validated" ? t(" On the map.", " Sur la carte.") : t(" Not on the map yet.", " Pas encore sur la carte.")}</p>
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
          {can ? <button type="submit" className={`${buttonClass} self-start`}>{t("Save", "Enregistrer")}</button> : null}
        </fieldset>
      </form>
    </div>
  );
}

export default function SettingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Settings searchParams={searchParams} /></Suspense>
    </main>
  );
}
