import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { MobileTabBar, TabBarView } from "./mobile-tab-bar";

async function LocalizedTabs() {
  const user = await getCurrentUser().catch(() => null);
  const locale = await requestLocale(null, user?.locale);
  return <MobileTabBar fr={locale === "fr-CA"} />;
}

/** Phones and tablets: Home, Browse, List, Orders, Account, fixed to the bottom of the screen. */
export function MobileTabs() {
  return (
    <Suspense fallback={<TabBarView fr={false} path="" />}>
      <LocalizedTabs />
    </Suspense>
  );
}
