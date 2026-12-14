"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const icon = "h-6 w-6";
const ICONS = {
  home: <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>,
  browse: <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>,
  list: <svg viewBox="0 0 24 24" className="h-8 w-8 rounded-lg bg-rent p-1 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>,
  orders: <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>,
  account: <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>,
};

export function MobileTabBar({ fr }: { fr: boolean }) {
  return <TabBarView fr={fr} path={usePathname()} />;
}

/** Without the current path (used before the page streams in): nothing is highlighted. */
export function TabBarView({ fr, path }: { fr: boolean; path: string }) {
  const tabs = [
    { href: "/", key: "home", label: fr ? "Accueil" : "Home", active: path === "/" },
    { href: "/browse", key: "browse", label: fr ? "Parcourir" : "Browse", active: path.startsWith("/browse") },
    { href: "/post", key: "list", label: fr ? "Publier" : "List", active: path.startsWith("/post") || path.startsWith("/sell/listings/new") },
    { href: "/orders", key: "orders", label: fr ? "Commandes" : "Orders", active: path.startsWith("/orders") },
    { href: "/account", key: "account", label: fr ? "Compte" : "Account", active: path.startsWith("/account") || (path.startsWith("/sell") && !path.startsWith("/sell/listings/new")) },
  ] as const;
  return (
    <nav aria-label={fr ? "Navigation principale" : "Main navigation"}
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-line bg-white/95 px-1 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.active ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${t.active ? "text-rent" : "text-zinc-500"}`}>
          {ICONS[t.key]}
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
