import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { DashboardShell } from "@/components/dashboard/shell";
import { DashNav, DashNavView, type DashItem, type DashNavProps } from "@/components/dashboard/dash-nav";
import { listMyOrganizations, type MyOrganization } from "@/modules/vendors/service";
import { myConversations } from "@/modules/messages/messages";
import { listBookingRequests, listVendorBookings } from "@/modules/booking/handover";
import { listVendorSales } from "@/modules/booking/sales";

function items(fr: boolean): DashItem[] {
  const t = (en: string, f: string) => (fr ? f : en);
  return [
    { key: "overview", href: "/sell", label: t("Overview", "Aperçu"), icon: "overview", exact: true },
    { key: "insights", href: "/sell/insights", label: t("Insights", "Statistiques"), icon: "chart" },
    { key: "orders", href: "/sell/orders", label: t("Orders", "Commandes"), icon: "orders" },
    { key: "scan", href: "/sell/scan", label: t("Scan", "Scanner"), icon: "box" },
    { key: "calendar", href: "/sell/calendar", label: t("Calendar", "Calendrier"), icon: "block" },
    { key: "listings", href: "/sell/listings", label: t("Listings", "Annonces"), icon: "listings" },
    { key: "import", href: "/sell/import", label: t("Import from Facebook", "Importer de Facebook"), icon: "import" },
    { key: "quotes", href: "/sell/quotes", label: t("Quotes", "Soumissions"), icon: "quote" },
    { key: "returns", href: "/sell/returns", label: t("Returns", "Retours"), icon: "arrowDown" },
    { key: "messages", href: "/sell/messages", label: t("Messages", "Messages"), icon: "messages" },
    { key: "reviews", href: "/sell/reviews", label: t("Reviews", "Avis"), icon: "reviews" },
    { key: "promotions", href: "/sell/promotions", label: t("Promotions", "Promotions"), icon: "sparkle", section: t("Store settings", "Réglages de la boutique") },
    { key: "pricing", href: "/sell/pricing", label: t("Pricing and schedule", "Prix et horaire"), icon: "chart", section: t("Store settings", "Réglages de la boutique") },
    { key: "terms", href: "/sell/terms", label: t("Rental terms and checklists", "Conditions et listes"), icon: "quote", section: t("Store settings", "Réglages de la boutique") },
    { key: "documents", href: "/sell/documents", label: t("Licences and permits", "Licences et permis"), icon: "insurance", section: t("Store settings", "Réglages de la boutique") },
    { key: "shipping", href: "/sell/shipping", label: t("Shipping", "Expédition"), icon: "box", section: t("Store settings", "Réglages de la boutique") },
    { key: "automations", href: "/sell/automations", label: t("Automatic messages", "Messages automatiques"), icon: "sparkle", section: t("Store settings", "Réglages de la boutique") },
    { key: "settings", href: "/sell/settings", label: t("Store details", "Détails de la boutique"), icon: "store", section: t("Store settings", "Réglages de la boutique") },
    { key: "team", href: "/sell/team", label: t("Team", "Équipe"), icon: "team", section: t("Store settings", "Réglages de la boutique") },
    { key: "payouts", href: "/sell/payouts", label: t("Payouts", "Versements"), icon: "payouts", section: t("Store settings", "Réglages de la boutique") },
    { key: "delivery", href: "/sell/delivery", label: t("Delivery", "Livraison"), icon: "delivery", section: t("Store settings", "Réglages de la boutique") },
    { key: "insurance", href: "/sell/insurance", label: t("Insurance", "Assurance"), icon: "insurance", section: t("Store settings", "Réglages de la boutique") },
  ];
}

function navProps(fr: boolean, stores: MyOrganization[]): DashNavProps {
  const base = siteUrl().replace(/\/$/, "");
  return {
    label: fr ? "Menu de la boutique" : "Store menu",
    items: items(fr),
    contexts: stores.map((s) => ({ id: s.id, name: s.display_name, href: s.handle ? `${base}/v/${s.handle}` : null })),
    contextParam: "store",
    switchLabel: fr ? "Changer" : "Switch",
    visitLabel: fr ? "Voir la boutique" : "View your store",
    action: { href: "/sell/listings/new", label: fr ? "Ajouter un article" : "Add an item" },
  };
}

const count = (p: Promise<number>) => p.catch(() => 0);

/** Things waiting on the store, for the small counts in the menu. */
async function storeBadges(orgId: string): Promise<Record<string, number>> {
  const [messages, requests, bookings, sales] = await Promise.all([
    count(myConversations(orgId).then((c) => c.reduce((n, x) => n + x.unread, 0))),
    count(listBookingRequests(orgId).then((r) => r.length)),
    count(listVendorBookings(orgId).then((b) => b.filter((x) => x.booking_status === "confirmed").length)),
    count(listVendorSales(orgId).then((s) => s.filter((x) => x.sale_status === "confirmed").length)),
  ]);
  return { messages, orders: requests + bookings + sales };
}

async function SellSide() {
  const user = await getCurrentUser();
  if (!user) return null;
  const stores = await listMyOrganizations(user.id).catch(() => []);
  if (stores.length === 0) return null;
  const fr = user.locale === "fr-CA";
  const badges = Object.fromEntries(await Promise.all(stores.slice(0, 5).map(async (s) => [s.id, await storeBadges(s.id)] as const)));
  const props = navProps(fr, stores);
  return (
    <Suspense fallback={<DashNavView {...props} path="" current={null} />}>
      <DashNav {...props} badges={badges} />
    </Suspense>
  );
}

export default function SellLayout({ children }: LayoutProps<"/sell">) {
  return (
    <DashboardShell side={<Suspense fallback={<div className="h-14 lg:h-80" />}><SellSide /></Suspense>} notice={<Suspense fallback={null}><SchemaBanner /></Suspense>}>
      {children}
    </DashboardShell>
  );
}
