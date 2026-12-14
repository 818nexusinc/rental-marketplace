import Link from "next/link";
import { FormDraft } from "@/components/form-draft";
import { FormSteps } from "@/components/form-steps";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { siteSettings, type Collection, type Faq, type SitePage } from "@/modules/content/content";
import { listCategories } from "@/modules/listings/service";
import { refreshSitemapAction, saveCollectionAction, saveFaqAction, savePageAction, saveSettingsAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Content", robots: { index: false } };
type SP = Promise<{ tab?: string; notice?: string; edit?: string }>;
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved. The site shows it within a minute.", "Enregistré. Le site l'affiche d'ici une minute."], sitemap: ["Sitemap refreshed.", "Plan du site actualisé."],
  slug_taken: ["That web address is already used.", "Cette adresse Web est déjà utilisée."], invalid: ["Check the fields (lengths, web address).", "Vérifiez les champs (longueurs, adresse Web)."],
  not_allowed: ["Only admins can change site content.", "Seuls les administrateurs peuvent modifier le contenu du site."],
};
const TABS = [["pages", "Pages and blog", "Pages et blogue"], ["faq", "FAQ", "FAQ"], ["collections", "Collections", "Collections"], ["site", "Homepage, theme, links and SEO", "Accueil, thème, liens et SEO"]] as const;
const THEME_FR: Record<string, string> = { none: "aucun", winter: "hiver", spring: "printemps", summer: "été", autumn: "automne", holiday: "Fêtes" };
const field = "flex flex-col gap-1 text-sm font-medium";

async function Content({ searchParams }: { searchParams: SP }) {
  await requireStaff("/admin/content");
  const { fr, t } = await staffT();
  const { tab = "pages", notice, edit } = await searchParams;
  const db = await createSupabaseServerClient();
  const [pages, faqs, collections, settings, categories] = await Promise.all([
    db.from("site_pages").select("*").order("updated_at", { ascending: false }).limit(200).then((r) => (r.data ?? []) as SitePage[]),
    db.from("faqs").select("id, question_en, question_fr, answer_en, answer_fr, sort, category:categories(slug)").order("sort").limit(200).then((r) => (r.data ?? []) as unknown as Faq[]),
    db.from("collections").select("*").order("sort").limit(100).then((r) => (r.data ?? []) as Collection[]),
    siteSettings(), listCategories(),
  ]);
  const editing = pages.find((p) => p.id === edit);
  const catOptions = () => <><option value="">—</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{fr ? c.name_fr : c.name_en}</option>)}</>;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Site content", "Contenu du site")}</h1>
      <nav className="flex flex-wrap gap-2">{TABS.map(([k, label, labelFr]) => <Link key={k} href={`/admin/content?tab=${k}`} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-ink text-white" : "border border-line"}`}>{fr ? labelFr : label}</Link>)}</nav>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      <p className="text-sm text-zinc-600">{t("Text formatting: blank line between paragraphs,", "Mise en forme : une ligne vide entre les paragraphes,")} <code>## Heading</code>, <code>- list item</code>, <code>**bold**</code>, <code>[link](/browse)</code>.</p>

      {tab === "pages" ? (<>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line text-sm">
          {pages.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 p-3"><span><strong>{p.title_en}</strong> · {p.kind === "post" ? `/blog/${p.slug}` : `/p/${p.slug}`} {p.is_published ? "" : t("· draft", "· brouillon")}</span><Link href={`/admin/content?tab=pages&edit=${p.id}`} className="underline">{t("Edit", "Modifier")}</Link></li>)}
        </ul>
        <form key={editing?.id ?? "new"} action={savePageAction}>
          <h2 className="mb-3 text-lg font-semibold">{editing ? `${t("Edit", "Modifier")} : ${fr ? editing.title_fr : editing.title_en}` : t("New page or post", "Nouvelle page ou publication")}</h2>
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <FormSteps accent="ink" saveKey={`site-page:${editing?.id ?? "new"}`} fr={fr}
            steps={[
              { title: t("Basics", "L'essentiel"), hint: t("What it is and where it lives.", "Ce que c'est et où ça se trouve.") },
              { title: t("English", "Anglais"), hint: t("Title and text. Use ## for headings, - for lists, **bold**, [text](link).", "Titre et texte en anglais. ## pour les titres, - pour les listes, **gras**, [texte](lien).") },
              { title: "Français", hint: "Titre et texte. ## pour les titres, - pour les listes." },
              { title: t("Search and publish", "Recherche et publication"), hint: t("What search engines show, and whether it's live.", "Ce que montrent les moteurs de recherche, et si c'est en ligne.") },
            ]}
            submit={<button type="submit" className={buttonClass}>{t("Save", "Enregistrer")}</button>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={field}>{t("Type", "Type")}<select name="kind" defaultValue={editing?.kind ?? "page"} className={inputClass}><option value="page">{t("Information page (/p/…)", "Page d'information (/p/…)")}</option><option value="post">{t("Blog post (/blog/…)", "Billet de blogue (/blog/…)")}</option></select></label>
              <label className={field}>{t("Web address (optional)", "Adresse Web (facultatif)")}<input name="slug" defaultValue={editing?.slug ?? ""} placeholder="how-deposits-work" pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputClass} />
                <span className="text-xs font-normal text-zinc-500">{t("Lowercase words joined by dashes. Made from the English title if left empty.", "Mots en minuscules reliés par des tirets. Tiré du titre anglais si laissé vide.")}</span></label>
            </div>
            <div className="flex flex-col gap-4">
              <label className={field}>{t("Title (English)", "Titre (anglais)")}<input name="titleEn" required minLength={2} maxLength={120} defaultValue={editing?.title_en} className={inputClass} /></label>
              <label className={field}>{t("Text (English)", "Texte (anglais)")}<textarea name="bodyEn" rows={16} defaultValue={editing?.body_en} className={inputClass} /></label>
            </div>
            <div className="flex flex-col gap-4">
              <label className={field}>Titre (français)<input name="titleFr" required minLength={2} maxLength={120} defaultValue={editing?.title_fr} className={inputClass} /></label>
              <label className={field}>Texte (français)<textarea name="bodyFr" rows={16} defaultValue={editing?.body_fr} className={inputClass} /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={field}>{t("Search description (English, 160)", "Description de recherche (anglais, 160)")}<input name="metaEn" maxLength={160} defaultValue={editing?.meta_description_en ?? ""} className={inputClass} /></label>
              <label className={field}>Description de recherche (français, 160)<input name="metaFr" maxLength={160} defaultValue={editing?.meta_description_fr ?? ""} className={inputClass} /></label>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="published" defaultChecked={editing?.is_published} className="size-4" />{t("Published (visible to everyone)", "Publié (visible par tous)")}</label>
            </div>
          </FormSteps>
        </form>
      </>) : null}

      {tab === "faq" ? (<>
        {faqs.map((q) => (
          <form key={q.id} action={saveFaqAction} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={q.id} />
            <input name="qEn" defaultValue={q.question_en} className={inputClass} aria-label={t("Question (English)", "Question (anglais)")} />
            <input name="qFr" defaultValue={q.question_fr} className={inputClass} aria-label="Question (français)" />
            <textarea name="aEn" rows={3} defaultValue={q.answer_en} className={inputClass} aria-label={t("Answer (English)", "Réponse (anglais)")} />
            <textarea name="aFr" rows={3} defaultValue={q.answer_fr} className={inputClass} aria-label="Réponse (français)" />
            <select name="category" defaultValue={q.category?.slug ?? ""} className={inputClass} aria-label={t("Category (empty = site-wide)", "Catégorie (vide = tout le site)")}>{catOptions()}</select>
            <div className="flex gap-2"><input name="sort" type="number" defaultValue={q.sort} className={`${inputClass} w-20`} aria-label={t("Order", "Ordre")} />
              <button type="submit" className={buttonClass}>{t("Save", "Enregistrer")}</button><button type="submit" name="delete" value="1" className="rounded-lg border border-line px-3 text-red-700">{t("Delete", "Supprimer")}</button></div>
          </form>
        ))}
        <form action={saveFaqAction} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
          <h2 className="text-lg font-semibold sm:col-span-2">{t("New question", "Nouvelle question")}</h2>
          <input name="qEn" required placeholder={t("Question (English)", "Question (anglais)")} className={inputClass} /><input name="qFr" required placeholder="Question (français)" className={inputClass} />
          <textarea name="aEn" required rows={3} placeholder={t("Answer (English)", "Réponse (anglais)")} className={inputClass} /><textarea name="aFr" required rows={3} placeholder="Réponse" className={inputClass} />
          <select name="category" className={inputClass} aria-label={t("Category (empty = site-wide)", "Catégorie (vide = tout le site)")}>{catOptions()}</select>
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Add", "Ajouter")}</button>
        </form>
      </>) : null}

      {tab === "collections" ? (<>
        {[...collections, null].map((c) => (
          <form key={c?.id ?? "new"} action={saveCollectionAction} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-3">
            {c ? <input type="hidden" name="id" value={c.id} /> : <h2 className="text-lg font-semibold sm:col-span-3">{t("New collection", "Nouvelle collection")}</h2>}
            <input name="titleEn" required defaultValue={c?.title_en} placeholder={t("Title (English)", "Titre (anglais)")} className={inputClass} />
            <input name="titleFr" required defaultValue={c?.title_fr} placeholder="Titre (français)" className={inputClass} />
            <input name="slug" defaultValue={c?.slug} placeholder={t("web address (optional)", "adresse Web (facultatif)")} className={inputClass} />
            <input name="descEn" defaultValue={c?.description_en ?? ""} placeholder={t("Description (English)", "Description (anglais)")} className={inputClass} />
            <input name="descFr" defaultValue={c?.description_fr ?? ""} placeholder="Description (français)" className={inputClass} />
            <select name="rule" defaultValue={c?.rule ?? "manual"} className={inputClass}>
              <option value="manual">{t("Hand-picked listings", "Annonces choisies à la main")}</option><option value="category">{t("Newest in a category", "Les plus récentes d'une catégorie")}</option><option value="newest">{t("Newest overall", "Les plus récentes")}</option>
              <option value="popular">{t("Most booked (90 days)", "Les plus réservées (90 jours)")}</option><option value="deals">{t("Listings with discounts", "Annonces avec rabais")}</option></select>
            <select name="category" defaultValue={c?.category_slug ?? ""} className={inputClass} aria-label={t("Category (for 'Newest in a category')", "Catégorie (pour « Les plus récentes d'une catégorie »)")}>{catOptions()}</select>
            <input name="codes" defaultValue={c?.share_codes.join(", ")} placeholder={t("Listing links or codes (hand-picked)", "Liens ou codes d'annonces (choisies à la main)")} className={`${inputClass} sm:col-span-2`} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="home" defaultChecked={c?.show_on_home} />{t("Show on the home page", "Afficher sur la page d'accueil")}</label>
            <input name="sort" type="number" defaultValue={c?.sort ?? 0} className={`${inputClass} w-20`} aria-label={t("Order", "Ordre")} />
            <div className="flex gap-2"><button type="submit" className={buttonClass}>{c ? t("Save", "Enregistrer") : t("Add", "Ajouter")}</button>
              {c ? <><button type="submit" name="delete" value="1" className="rounded-lg border border-line px-3 text-red-700">{t("Delete", "Supprimer")}</button><Link href={`/c/${c.slug}`} className="self-center underline">{t("View", "Voir")}</Link></> : null}</div>
          </form>
        ))}
      </>) : null}

      {tab === "site" ? (
        <form action={saveSettingsAction} className="flex flex-col gap-6 rounded-xl border border-line p-4">
          <FormDraft storageKey="site-settings" />
          <fieldset className="flex flex-col gap-2"><legend className="mb-1 text-lg font-semibold">{t("Homepage banners (up to 3)", "Bannières de la page d'accueil (jusqu'à 3)")}</legend>
            {[0, 1, 2].map((i) => { const b = settings.banners[i]; return (
              <div key={i} className="grid gap-2 sm:grid-cols-3">
                <input name={`b${i}_title_en`} defaultValue={b?.title_en} placeholder={t("Title (English)", "Titre (anglais)")} className={inputClass} />
                <input name={`b${i}_title_fr`} defaultValue={b?.title_fr} placeholder="Titre (français)" className={inputClass} />
                <input name={`b${i}_href`} defaultValue={b?.href} placeholder={t("Link, e.g. /c/wedding-season", "Lien, p. ex. /c/saison-des-mariages")} className={inputClass} />
                <input name={`b${i}_text_en`} defaultValue={b?.text_en} placeholder={t("Line (English)", "Ligne (anglais)")} className={inputClass} />
                <input name={`b${i}_text_fr`} defaultValue={b?.text_fr} placeholder="Ligne (français)" className={inputClass} />
                <select name={`b${i}_tone`} defaultValue={b?.tone ?? "ink"} className={inputClass}><option value="ink">{t("Dark", "Foncé")}</option><option value="rent">{t("Rent blue", "Bleu location")}</option><option value="buy">{t("Buy orange", "Orange achat")}</option><option value="give">{t("Give green", "Vert don")}</option></select>
              </div>); })}
          </fieldset>
          <label className={field}>{t("Seasonal theme", "Thème saisonnier")}<select name="theme" defaultValue={settings.theme} className={`${inputClass} w-60`}>
            {["none", "winter", "spring", "summer", "autumn", "holiday"].map((th) => <option key={th} value={th}>{fr ? THEME_FR[th] : th}</option>)}</select></label>
          {(["h", "f"] as const).map((p) => (
            <fieldset key={p} className="flex flex-col gap-2"><legend className="mb-1 text-lg font-semibold">{p === "h" ? t("Extra header links (up to 4)", "Liens d'en-tête supplémentaires (jusqu'à 4)") : t("Extra footer links (up to 4)", "Liens de pied de page supplémentaires (jusqu'à 4)")}</legend>
              {[0, 1, 2, 3].map((i) => { const x = (p === "h" ? settings.nav_header : settings.nav_footer)[i]; return (
                <div key={i} className="grid gap-2 sm:grid-cols-3">
                  <input name={`${p}${i}_label_en`} defaultValue={x?.label_en} placeholder={t("Label (English)", "Libellé (anglais)")} className={inputClass} />
                  <input name={`${p}${i}_label_fr`} defaultValue={x?.label_fr} placeholder="Libellé (français)" className={inputClass} />
                  <input name={`${p}${i}_href`} defaultValue={x?.href} placeholder={t("/p/about or https://…", "/p/a-propos ou https://…")} className={inputClass} />
                </div>); })}
            </fieldset>
          ))}
          <fieldset className="grid gap-2 sm:grid-cols-3"><legend className="mb-1 text-lg font-semibold">{t("Social accounts (https links)", "Comptes sociaux (liens https)")}</legend>
            {["facebook", "instagram", "tiktok", "youtube", "linkedin", "x"].map((k) => <input key={k} name={`social_${k}`} defaultValue={settings.social[k] ?? ""} placeholder={k} className={inputClass} />)}
          </fieldset>
          <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1 text-lg font-semibold">{t("Search engines: site title and description", "Moteurs de recherche : titre et description du site")}</legend>
            <input name="seo_title_en" maxLength={70} defaultValue={settings.seo.title_en} placeholder={t("Title (English)", "Titre (anglais)")} className={inputClass} />
            <input name="seo_title_fr" maxLength={70} defaultValue={settings.seo.title_fr} placeholder="Titre (français)" className={inputClass} />
            <input name="seo_desc_en" maxLength={160} defaultValue={settings.seo.description_en} placeholder={t("Description (English)", "Description (anglais)")} className={inputClass} />
            <input name="seo_desc_fr" maxLength={160} defaultValue={settings.seo.description_fr} placeholder="Description (français)" className={inputClass} />
          </fieldset>
          <button type="submit" className={`${buttonClass} w-fit`}>{t("Save site settings", "Enregistrer les réglages du site")}</button>
        </form>
      ) : null}
      {tab === "site" ? (
        <form action={refreshSitemapAction} className="flex items-center gap-3 text-sm">
          <button type="submit" className="rounded-lg border border-line px-4 py-2 font-semibold">{t("Refresh sitemap now", "Actualiser le plan du site")}</button>
          <a href="/sitemap.xml" className="underline">{t("View sitemap.xml", "Voir sitemap.xml")}</a>
        </form>
      ) : null}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Content searchParams={searchParams} /></Suspense></main>;
}
