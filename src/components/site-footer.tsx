import Link from "next/link";
import { Suspense } from "react";
import { SiteLogo } from "@/components/site-logo";
import { BrandBanner } from "@/components/brand-mark";
import { LanguageSwitch } from "@/components/language-switch";
import { requestLocale } from "@/lib/locale";
import type { Locale } from "@/modules/sharing/format";
import { DEFAULT_BRAND, siteSettings, type Brand, type NavLink } from "@/modules/content/content";

const link = "block py-1 text-zinc-600 transition-colors hover:text-ink";
const head = "mb-2 text-sm font-semibold text-ink";

function FooterBody({ locale, languageSwitch = true, links = [], social = {}, brand = DEFAULT_BRAND }: { locale: Locale; languageSwitch?: boolean; links?: NavLink[]; social?: Record<string, string>; brand?: Brand }) {
  const fr = locale === "fr-CA";
  const l = fr ? "&lang=fr" : "";
  return (
    <div className="page-x py-12 text-[15px]">
      <BrandBanner fr={fr} className="mb-12" />
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight"><SiteLogo brand={brand} fr={fr} size="sm" /></span>
          <p className="max-w-xs text-zinc-600">{fr ? brand.tagline_fr : brand.tagline_en}</p>
        </div>
        <nav aria-label={fr ? "Marché" : "Marketplace"}>
          <h2 className={head}>{fr ? "Marché" : "Marketplace"}</h2>
          <Link href={`/browse?mode=rent${l}`} className={link}>{fr ? "Louer" : "Rent"}</Link>
          <Link href={`/browse?mode=buy${l}`} className={link}>{fr ? "Acheter" : "Buy"}</Link>
          <Link href={`/browse?mode=free${l}`} className={link}>{fr ? "Articles gratuits" : "Free items"}</Link>
          <Link href={fr ? "/browse?lang=fr" : "/browse"} className={link}>{fr ? "Toutes les catégories" : "All categories"}</Link>
          <Link href="/requests/new" className={link}>{fr ? "Demander un article" : "Ask for an item"}</Link>
        </nav>
        <nav aria-label={fr ? "Vendre" : "Selling"}>
          <h2 className={head}>{fr ? "Vendre" : "Selling"}</h2>
          <Link href="/post" className={link}>{fr ? "Publier un article" : "Post an item"}</Link>
          <Link href="/sell/import" className={link}>{fr ? "Importer de Facebook en un clic" : "Import from Facebook in one click"}</Link>
          <Link href="/sell/onboarding" className={link}>{fr ? "Ouvrir une boutique" : "Open a store"}</Link>
          <Link href="/sell" className={link}>{fr ? "Gérer votre boutique" : "Manage your store"}</Link>
          <Link href="/give" className={link}>{fr ? "Donner un article" : "Give something away"}</Link>
          <Link href="/requests" className={link}>{fr ? "Articles recherchés" : "Wanted items"}</Link>
        </nav>
        <nav aria-label={fr ? "Votre compte" : "Your account"}>
          <h2 className={head}>{fr ? "Votre compte" : "Your account"}</h2>
          <Link href="/account" className={link}>{fr ? "Tableau de bord" : "Dashboard"}</Link>
          <Link href="/orders" className={link}>{fr ? "Commandes" : "Orders"}</Link>
          <Link href="/account/privacy" className={link}>{fr ? "Confidentialité" : "Privacy"}</Link>
          <Link href={fr ? "/how-it-works?lang=fr" : "/how-it-works"} className={link}>{fr ? "Comment ça marche" : "How it works"}</Link>
          <Link href={fr ? "/faq?lang=fr" : "/faq"} className={link}>{fr ? "Questions et réponses" : "Questions and answers"}</Link>
          <Link href={fr ? "/blog?lang=fr" : "/blog"} className={link}>{fr ? "Blogue" : "Blog"}</Link>
          {links.map((x) => <Link key={x.href} href={x.href} className={link}>{fr ? x.label_fr : x.label_en}</Link>)}
        </nav>
      </div>
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-sm text-zinc-500">
        <span>
          {fr
            ? "Fait au Nouveau-Brunswick. Prix en dollars canadiens; la TVH est ajoutée au paiement."
            : "Made in New Brunswick. Prices in Canadian dollars; HST is added at checkout."}
        </span>
        {Object.keys(social).length ? (
          <span className="flex flex-wrap gap-3">
            {Object.entries(social).filter(([, url]) => /^https:\/\//.test(url)).map(([name, url]) => (
              <a key={name} href={url} rel="noopener noreferrer me" target="_blank" className="font-medium capitalize text-zinc-600 hover:text-ink">{name}</a>
            ))}
          </span>
        ) : null}
        {languageSwitch ? <LanguageSwitch locale={locale} /> : null}
      </div>
    </div>
  );
}

async function LocalizedFooter() {
  const [locale, settings] = await Promise.all([requestLocale(), siteSettings()]);
  return <FooterBody locale={locale} links={settings.nav_footer} social={settings.social} brand={settings.brand} />;
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-fog">
      <Suspense fallback={<FooterBody locale="en-CA" languageSwitch={false} />}>
        <LocalizedFooter />
      </Suspense>
    </footer>
  );
}
