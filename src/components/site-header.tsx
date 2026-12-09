import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { BuoyMark } from "@/components/buoy-mark";
import { LanguageSwitch } from "@/components/language-switch";
import { HtmlLang } from "@/components/html-lang";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";

const navLink =
  "inline-flex min-h-11 items-center rounded-full px-3 font-semibold text-ink transition-colors hover:bg-fog";
const ctaLink =
  "press inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-ink px-4 font-bold text-white shadow-ink-sm hover:bg-rent";

function Wordmark({ fr }: { fr: boolean }) {
  return (
    <Link href={fr ? "/?lang=fr" : "/"} className="flex shrink-0 items-center gap-2.5 rounded-xl">
      <BuoyMark />
      <span className="font-display text-[15px] font-bold tracking-tight text-ink sm:text-lg">
        {fr ? "Marché de location" : "Rental Marketplace"}
      </span>
    </Link>
  );
}

async function HeaderNav() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  const fr = locale === "fr-CA";
  const q = fr ? "?lang=fr" : "";

  const primary = (
    <>
      <Link href={`/browse${q}`} className={navLink}>{fr ? "Parcourir" : "Browse"}</Link>
      <Link href="/give" className={navLink}>{fr ? "Donner" : "Give away"}</Link>
    </>
  );
  const account = user ? (
    <>
      <Link href="/orders" className={navLink}>{fr ? "Commandes" : "Orders"}</Link>
      <Link href="/sell" className={navLink}>{fr ? "Votre boutique" : "Your store"}</Link>
      <Link href="/account" className={navLink}>{fr ? "Compte" : "Account"}</Link>
      <form action={signOut}>
        <button type="submit" className={`${navLink} text-zinc-600`}>{fr ? "Déconnexion" : "Sign out"}</button>
      </form>
    </>
  ) : (
    <>
      <Link href="/sign-in" className={navLink}>{fr ? "Connexion" : "Sign in"}</Link>
      <Link href="/sell/onboarding" className={ctaLink}>{fr ? "Ouvrir votre boutique" : "Open your store"}</Link>
    </>
  );

  return (
    <div className="flex flex-1 items-center justify-between gap-4">
      <HtmlLang locale={locale} />
      <Wordmark fr={fr} />
      {/* Wide screens: everything in one row. */}
      <nav aria-label={fr ? "Principal" : "Main"} className="hidden items-center gap-1 text-[15px] lg:flex">
        {primary}
        <span className="mx-1 h-6 w-0.5 rounded bg-zinc-200" aria-hidden="true" />
        <LanguageSwitch locale={locale} />
        {account}
      </nav>
      {/* Phones and tablets: a menu that works without JavaScript. */}
      <div className="flex items-center gap-2 lg:hidden">
        <details className="group relative">
          <summary className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-ink bg-white px-4 font-bold">
            <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="group-open:hidden" />
              <path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="hidden group-open:block" />
            </svg>
            {fr ? "Menu" : "Menu"}
          </summary>
          <nav aria-label={fr ? "Principal" : "Main"}
            className="reveal absolute right-0 top-[calc(100%+10px)] z-50 flex w-64 flex-col gap-1 rounded-3xl border-2 border-ink bg-white p-3 shadow-ink">
            {primary}
            {account}
            <div className="mt-1 border-t-2 border-fog pt-2"><LanguageSwitch locale={locale} /></div>
          </nav>
        </details>
      </div>
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex w-full max-w-6xl items-center px-4 py-2.5 sm:px-6">
        <Suspense fallback={<div className="h-11" />}>
          <HeaderNav />
        </Suspense>
      </div>
    </header>
  );
}
