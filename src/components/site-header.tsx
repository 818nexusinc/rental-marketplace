import { siteSettings } from "@/modules/content/content";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { SiteLogo } from "@/components/site-logo";
import { LanguageSwitch } from "@/components/language-switch";
import { HtmlLang } from "@/components/html-lang";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { hasAny, myStaffRoles } from "@/modules/admin/staff";
import { ModeLinks, ModeLinksStatic } from "@/components/mode-links";
import { HeaderHeight } from "@/components/header-height";

const SearchIcon = ({ className = "h-[18px] w-[18px]" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" strokeLinecap="round" />
  </svg>
);

/** The three ways to trade, always one tap away. */
export function modeLinks(fr: boolean) {
  const q = fr ? "&lang=fr" : "";
  return [
    { href: `/browse?mode=rent${q}`, mode: "rent" as const, mark: "mark-rent", label: fr ? "Louer" : "Rent" },
    { href: `/browse?mode=buy${q}`, mode: "buy" as const, mark: "mark-buy", label: fr ? "Acheter" : "Buy" },
    { href: `/browse?mode=free${q}`, mode: "free" as const, mark: "mark-give", label: fr ? "Donner" : "Give away" },
  ];
}

function SearchForm({ fr, compact = false }: { fr: boolean; compact?: boolean }) {
  return (
    <form action="/browse" role="search"
      className="flex h-12 min-w-0 flex-1 items-center rounded-xl border border-line-strong bg-white p-1 transition-shadow focus-within:border-rent focus-within:shadow-[0_0_0_4px_var(--color-rent-soft)]">
      {fr ? <input type="hidden" name="lang" value="fr" /> : null}
      {compact ? <span className="pl-3 text-zinc-500"><SearchIcon /></span> : null}
      <label className="sr-only" htmlFor={compact ? "q-phone" : "q-wide"}>{fr ? "Que cherchez-vous?" : "What are you looking for?"}</label>
      <input id={compact ? "q-phone" : "q-wide"} name="q" type="search" enterKeyHint="search"
        placeholder={fr ? "Que cherchez-vous?" : "What are you looking for?"}
        className="h-full min-w-0 flex-[1.5] bg-transparent px-3 text-[15px] outline-none placeholder:text-zinc-500" />
      {compact ? null : (
        <>
          <span className="h-6 w-px bg-line" aria-hidden="true" />
          <label className="sr-only" htmlFor="city-wide">{fr ? "Ville" : "Town"}</label>
          <input id="city-wide" name="city" placeholder={fr ? "Ville, p. ex. Moncton" : "Town, e.g. Moncton"}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-zinc-500" />
          <button type="submit" className="press inline-flex h-10 items-center gap-2 rounded-lg bg-rent px-4 text-[15px] font-semibold text-white hover:bg-rent-dark">
            <SearchIcon />{fr ? "Chercher" : "Search"}
          </button>
        </>
      )}
    </form>
  );
}

async function HeaderBody() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  const fr = locale === "fr-CA";
  const home = fr ? "/?lang=fr" : "/";
  const menuLink = "flex min-h-11 items-center rounded-lg px-3 text-[15px] font-medium text-ink hover:bg-fog";
  const settings = await siteSettings();
  const navExtra = settings.nav_header.slice(0, 4);
  // The AI growth team is for the owner (admin and super admin staff) only.
  const owner = user ? hasAny(await myStaffRoles(user.id).catch(() => []), ["admin", "super_admin"]) : false;

  return (
    <>
      <HtmlLang locale={locale} />
      {/* Wide screens: logo, search, account. */}
      <div className="hidden h-[72px] items-center gap-6 lg:flex">
        <Link href={home} className="flex shrink-0 items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight">
          <SiteLogo brand={settings.brand} fr={fr} />
        </Link>
        <div className="flex max-w-2xl flex-1"><SearchForm fr={fr} /></div>
        <div className="ml-auto flex items-center gap-1">
          <LanguageSwitch locale={locale} compact />
          {user ? (
            <Link href="/cart" aria-label={fr ? "Panier" : "Cart"} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-fog"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.8l2-8H7" /><circle cx="9.5" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg></Link>
          ) : null}
          {user ? (
            <details className="relative">
              <summary className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-[15px] font-medium hover:bg-fog">
                <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-rent-soft text-sm font-bold text-rent">
                  {(user.displayName || user.email || "?").charAt(0).toUpperCase()}
                </span>
                {fr ? "Mon compte" : "My account"}
              </summary>
              <nav aria-label={fr ? "Compte" : "Account"} className="reveal absolute right-0 top-[calc(100%+8px)] z-50 flex w-60 flex-col rounded-xl border border-line bg-white p-2 shadow-ink">
                <Link href="/account" className={menuLink}>{fr ? "Tableau de bord" : "Dashboard"}</Link>
                <Link href="/orders" className={menuLink}>{fr ? "Commandes" : "Orders"}</Link>
                <Link href="/sell" className={menuLink}>{fr ? "Votre boutique" : "Your store"}</Link>
                {owner ? <Link href="/agents" className={menuLink}>{fr ? "Agents IA" : "AI Agents"}</Link> : null}
                <form action={signOut} className="mt-1 border-t border-line pt-1">
                  <button type="submit" className={`${menuLink} w-full text-zinc-600`}>{fr ? "Déconnexion" : "Sign out"}</button>
                </form>
              </nav>
            </details>
          ) : (
            <Link href="/sign-in" className="flex min-h-10 items-center rounded-lg px-3 text-[15px] font-medium hover:bg-fog">{fr ? "Connexion" : "Sign in"}</Link>
          )}
          <Link href="/post" className="press ml-1 inline-flex h-10 items-center rounded-lg bg-ink px-4 text-[15px] font-semibold text-white hover:bg-zinc-800">
            {fr ? "Publier un article" : "List an item"}
          </Link>
        </div>
      </div>
      {/* Phones and tablets: logo and search; account lives in the bottom tab bar. */}
      <div className="flex items-center gap-3 pt-3 lg:hidden">
        <Link href={home} aria-label={fr ? "Accueil" : "Home"} className="shrink-0 rounded-lg"><SiteLogo brand={settings.brand} fr={fr} size="lg" nameless /></Link>
        <SearchForm fr={fr} compact />
        {user ? <Link href="/cart" aria-label={fr ? "Panier" : "Cart"} className="grid h-12 w-10 shrink-0 place-items-center rounded-lg hover:bg-fog"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.8l2-8H7" /><circle cx="9.5" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg></Link> : null}
      </div>
      {/* The three ways to trade, under the search on every screen. */}
      <nav aria-label={fr ? "Façons d'échanger" : "Ways to trade"}
        className="grid grid-cols-3 gap-2 py-2.5 lg:flex lg:h-[52px] lg:items-center lg:gap-1 lg:py-0">
        <Suspense fallback={<ModeLinksStatic links={modeLinks(fr)} />}><ModeLinks links={modeLinks(fr)} /></Suspense>
        <span className="mx-2 hidden h-5 w-px bg-line lg:block" aria-hidden="true" />
        <Link href={fr ? "/browse?lang=fr" : "/browse"} className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink lg:flex">{fr ? "Toutes les catégories" : "All categories"}</Link>
        <Link href="/give" className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink lg:flex">{fr ? "Donner un article" : "Give something away"}</Link>
        <Link href="/requests" className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink lg:flex">{fr ? "Recherché" : "Wanted"}</Link>
        <Link href={fr ? "/how-it-works?lang=fr" : "/how-it-works"} className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink xl:flex">{fr ? "Comment ça marche" : "How it works"}</Link>
        <Link href={fr ? "/faq?lang=fr" : "/faq"} className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink xl:flex">FAQ</Link>
        {navExtra.map((x) => <Link key={x.href} href={x.href} className="hidden h-10 items-center rounded-lg px-3 text-[15px] text-zinc-600 hover:bg-fog hover:text-ink lg:flex">{fr ? x.label_fr : x.label_en}</Link>)}
      </nav>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
      <HeaderHeight />
      <div className="page-x">
        <Suspense fallback={<div className="h-[118px] lg:h-[124px]" />}>
          <HeaderBody />
        </Suspense>
      </div>
    </header>
  );
}
