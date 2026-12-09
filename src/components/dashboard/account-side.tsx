import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { DashNav, DashNavView, type DashItem, type DashNavProps } from "./dash-nav";
import { myConversations } from "@/modules/messages/messages";
import { listMyOrganizations } from "@/modules/vendors/service";

function navProps(fr: boolean, name: string, email: string | null, hasStore: boolean): DashNavProps {
  const t = (en: string, f: string) => (fr ? f : en);
  const settings = t("Settings", "Réglages");
  const selling = t("Selling", "Vendre");
  const items: DashItem[] = [
    { key: "overview", href: "/account", label: t("Overview", "Aperçu"), icon: "overview", exact: true },
    { key: "orders", href: "/orders", label: t("Orders", "Commandes"), icon: "orders" },
    { key: "passport", href: "/account/passport", label: "Trust Passport", icon: "passport" },
    { key: "verify", href: "/account/verify", label: t("Get verified", "Vérification"), icon: "verify", section: settings },
    { key: "phone", href: "/account/phone", label: t("Phone", "Téléphone"), icon: "phone", section: settings },
    { key: "address", href: "/account/address", label: t("Home address", "Adresse du domicile"), icon: "address", section: settings },
    { key: "privacy", href: "/account/privacy", label: t("Data and privacy", "Données et vie privée"), icon: "privacy", section: settings },
    hasStore
      ? { key: "store", href: "/sell", label: t("Your store", "Votre boutique"), icon: "store", section: selling }
      : { key: "store", href: "/sell/onboarding", label: t("Open a store", "Ouvrir une boutique"), icon: "store", section: selling },
  ];
  return { label: t("Account menu", "Menu du compte"), items, contexts: [{ id: "me", name, sub: email }] };
}

async function Side() {
  const user = await getCurrentUser();
  if (!user) return null;
  const fr = user.locale === "fr-CA";
  const [stores, conversations] = await Promise.all([
    listMyOrganizations(user.id).catch(() => []),
    myConversations().catch(() => []),
  ]);
  const props = navProps(fr, user.displayName, user.email, stores.length > 0);
  const badges = { me: { orders: conversations.reduce((n, c) => n + c.unread, 0) } };
  return (
    <Suspense fallback={<DashNavView {...props} path="" current={null} />}>
      <DashNav {...props} badges={badges} />
    </Suspense>
  );
}

/** Side menu for the customer's own pages (/account and /orders). */
export function AccountSide() {
  return <Suspense fallback={<div className="h-14 lg:h-80" />}><Side /></Suspense>;
}
