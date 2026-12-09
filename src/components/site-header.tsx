import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { LanguageSwitch } from "@/components/language-switch";
import { HtmlLang } from "@/components/html-lang";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";

async function HeaderNav() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  const fr = locale === "fr-CA";
  return (
    <div className="flex flex-1 items-center justify-between gap-4">
      <div className="flex items-center gap-6">
        <Link href="/" className="font-semibold text-zinc-900">{fr ? "Marché de location" : "Rental Marketplace"}</Link>
        <Link href="/browse" className="text-sm text-zinc-700 hover:text-zinc-900">{fr ? "Parcourir" : "Browse"}</Link>
        <Link href="/give" className="text-sm text-zinc-700 hover:text-zinc-900">{fr ? "Donner" : "Give away"}</Link>
      </div>
      <div className="flex items-center gap-4 text-sm">
        <HtmlLang locale={locale} />
        <LanguageSwitch locale={locale} />
        {user ? (
          <>
            <Link href="/sell" className="text-zinc-700 hover:text-zinc-900">{fr ? "Votre boutique" : "Your store"}</Link>
            <Link href="/account" className="text-zinc-700 hover:text-zinc-900">{fr ? "Compte" : "Account"}</Link>
            <form action={signOut}><button type="submit" className="text-zinc-500 hover:text-zinc-900">{fr ? "Déconnexion" : "Sign out"}</button></form>
          </>
        ) : (
          <>
            <Link href="/sign-in" className="text-zinc-700 hover:text-zinc-900">{fr ? "Connexion" : "Sign in"}</Link>
            <Link href="/sell/onboarding" className="rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800">{fr ? "Devenir vendeur" : "Become a vendor"}</Link>
          </>
        )}
      </div>
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-zinc-200">
      <div className="mx-auto flex w-full max-w-5xl items-center px-6 py-3">
        <Suspense fallback={<div className="h-8" />}>
          <HeaderNav />
        </Suspense>
      </div>
    </header>
  );
}
