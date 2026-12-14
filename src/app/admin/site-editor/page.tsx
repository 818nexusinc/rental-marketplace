import Link from "next/link";
import { Suspense } from "react";
import { SiteLogo } from "@/components/site-logo";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { siteSettings } from "@/modules/content/content";
import { saveBrandTextAction, saveLogoAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Site editor", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved. The header and footer use it now.", "Enregistré. L'en-tête et le pied de page l'utilisent maintenant."], logo_saved: ["New logo saved. It shows across the site now.", "Nouveau logo enregistré. Il s'affiche maintenant partout sur le site."],
  logo_removed: ["Logo removed. The site uses the built-in mark again.", "Logo retiré. Le site utilise de nouveau le symbole intégré."], logo_missing: ["Choose an image first.", "Choisissez d'abord une image."],
  logo_too_big: ["That file is over 1 MB. Export a smaller PNG or WebP.", "Ce fichier dépasse 1 Mo. Exportez un PNG ou un WebP plus léger."], logo_type: ["Use a PNG, JPEG or WebP image (SVG isn't accepted for safety).", "Utilisez une image PNG, JPEG ou WebP (le SVG n'est pas accepté, par sécurité)."],
  not_authorized: ["Only admins can change the site's brand.", "Seuls les administrateurs peuvent modifier l'image de marque."], needs_migration: ["The database needs migration 0074 first.", "La base de données a d'abord besoin de la migration 0074."], failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."],
};
const field = "h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-[15px]";

async function Editor({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/site-editor");
  const { fr, t } = await staffT();
  const admin = hasAny(roles, ["admin", "super_admin"]);
  const { notice } = await searchParams;
  const brand = (await siteSettings()).brand;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="text-zinc-600 underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Site editor", "Éditeur du site")}</h1>
        <p className="max-w-3xl text-zinc-600">{t("Your logo, site name and tagline. Changes show in the header and footer on every page within a minute. Pages, banners, menus and FAQs are in", "Votre logo, le nom du site et le slogan. Les changements paraissent dans l'en-tête et le pied de page de chaque page d'ici une minute. Les pages, bannières, menus et FAQ se trouvent dans")} <Link href="/admin/content" className="font-semibold text-rent underline">{t("Site content", "Contenu du site")}</Link>.</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-xl border border-line bg-white p-4">{NOTICES[notice][fr ? 1 : 0]}</p> : null}

      <section aria-labelledby="preview" className="flex flex-col gap-3">
        <h2 id="preview" className="text-lg font-semibold">{t("Preview", "Aperçu")}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600">{t("Header, English", "En-tête, anglais")}</p>
            <div className="flex h-[72px] items-center gap-2.5 rounded-2xl border border-line bg-white px-5 text-lg font-bold tracking-tight"><SiteLogo brand={brand} fr={false} /></div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600">{t("Header, French", "En-tête, français")}</p>
            <div className="flex h-[72px] items-center gap-2.5 rounded-2xl border border-line bg-white px-5 text-lg font-bold tracking-tight"><SiteLogo brand={brand} fr /></div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600">{t("Phone header", "En-tête sur téléphone")}</p>
            <div className="flex h-[72px] items-center rounded-2xl border border-line bg-white px-5"><SiteLogo brand={brand} fr={fr} size="lg" nameless /></div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600">{t("Footer", "Pied de page")}</p>
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
              <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight"><SiteLogo brand={brand} fr={fr} size="sm" /></span>
              <p className="text-sm text-zinc-600">{fr ? brand.tagline_fr : brand.tagline_en}</p>
            </div>
          </div>
        </div>
      </section>

      {admin ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <section aria-labelledby="logo" className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
            <h2 id="logo" className="text-lg font-semibold">{t("Logo", "Logo")}</h2>
            <form action={saveLogoAction} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">{t("Upload a logo", "Téléverser un logo")}
                <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required
                  className="block w-full rounded-lg border border-dashed border-line-strong bg-fog p-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-2 file:font-semibold file:text-white" />
              </label>
              <p className="text-sm text-zinc-600">{t("PNG, JPEG or WebP, up to 1 MB. A wide logo on a transparent background works best (about 400 × 100 pixels). It's shown at 32–40 pixels tall.", "PNG, JPEG ou WebP, jusqu'à 1 Mo. Un logo large sur fond transparent fonctionne le mieux (environ 400 × 100 pixels). Il est affiché à 32–40 pixels de haut.")}</p>
              <button className="press inline-flex h-11 w-fit items-center rounded-lg bg-ink px-5 font-semibold text-white hover:bg-zinc-800">{t("Save logo", "Enregistrer le logo")}</button>
            </form>
            {brand.logo_path ? (
              <form action={saveLogoAction}>
                <input type="hidden" name="remove" value="1" />
                <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-4 text-sm font-semibold hover:border-ink">{t("Remove logo and use the built-in mark", "Retirer le logo et utiliser le symbole intégré")}</button>
              </form>
            ) : null}
          </section>

          <section aria-labelledby="name" className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
            <h2 id="name" className="text-lg font-semibold">{t("Name and tagline", "Nom et slogan")}</h2>
            <form action={saveBrandTextAction} className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium">{t("Site name (English)", "Nom du site (anglais)")}<input name="name_en" defaultValue={brand.name_en} maxLength={40} required className={field} /></label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">Nom du site (français)<input name="name_fr" defaultValue={brand.name_fr} maxLength={40} required lang="fr-CA" className={field} /></label>
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">{t("Tagline (English)", "Slogan (anglais)")}<input name="tagline_en" defaultValue={brand.tagline_en} maxLength={160} className={field} /></label>
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">Slogan (français)<input name="tagline_fr" defaultValue={brand.tagline_fr} maxLength={160} lang="fr-CA" className={field} /></label>
              <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><input type="checkbox" name="show_name" defaultChecked={brand.show_name} className="size-4" /> {t("Show the name next to the logo (turn off if the logo already contains the name)", "Afficher le nom à côté du logo (désactivez si le logo contient déjà le nom)")}</label>
              <button className="press inline-flex h-11 w-fit items-center rounded-lg bg-ink px-5 font-semibold text-white hover:bg-zinc-800">{t("Save", "Enregistrer")}</button>
            </form>
          </section>
        </div>
      ) : <p className="rounded-xl bg-fog p-4 text-zinc-700">{t("Only admins can change the brand.", "Seuls les administrateurs peuvent modifier l'image de marque.")}</p>}
    </div>
  );
}

export default function Page(props: { searchParams: SP }) {
  return <main className="w-full"><Suspense fallback={<p className="text-zinc-500">…</p>}><Editor {...props} /></Suspense></main>;
}
