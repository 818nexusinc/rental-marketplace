import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard/shell";
import { DashNav, DashNavView, type DashNavProps } from "@/components/dashboard/dash-nav";
import { myStaffRoles } from "@/modules/admin/staff";
import { staffFr } from "@/lib/staff-lang";

function nav(fr: boolean): DashNavProps {
  const t = (en: string, f: string) => (fr ? f : en);
  const review = t("Review queues", "Files de révision");
  const system = t("System", "Système");
  return {
    label: t("Staff menu", "Menu du personnel"),
    items: [
      { key: "overview", href: "/admin", label: t("Overview", "Vue d'ensemble"), icon: "overview", exact: true },
      { key: "approvals", href: "/admin/approvals", label: t("Listing and store approvals", "Approbation des annonces et boutiques"), icon: "listings", section: review },
      { key: "users", href: "/admin/users", label: t("People and stores", "Personnes et boutiques"), icon: "team", section: review },
      { key: "insurance", href: "/admin/insurance", label: t("Insurance certificates", "Certificats d'assurance"), icon: "insurance", section: review },
      { key: "catalog", href: "/admin/catalog", label: t("Catalog and filters", "Catalogue et filtres"), icon: "listings", section: review },
      { key: "documents", href: "/admin/documents", label: t("Licences and permits", "Licences et permis"), icon: "quote", section: review },
      { key: "reviews", href: "/admin/reviews", label: t("Store reviews", "Avis sur les boutiques"), icon: "reviews", section: review },
      { key: "ratings", href: "/admin/ratings", label: t("Customer ratings", "Évaluations des clients"), icon: "ratings", section: review },
      { key: "privacy", href: "/admin/privacy", label: t("Privacy requests", "Demandes de confidentialité"), icon: "privacy", section: review },
      { key: "reports", href: "/admin/reports", label: t("Reports", "Rapports"), icon: "overview", section: system },
      { key: "plans", href: "/admin/plans", label: t("Plans, commission, sign-up", "Forfaits, commission, inscription"), icon: "quote", section: system },
      { key: "emails", href: "/admin/emails", label: t("Emails sent", "Courriels envoyés"), icon: "emails", section: system },
      { key: "jobs", href: "/admin/jobs", label: t("Scheduled jobs", "Tâches planifiées"), icon: "jobs", section: system },
      { key: "marketing", href: "/admin/marketing", label: t("Marketing", "Marketing"), icon: "sparkle", section: system },
      { key: "site-editor", href: "/admin/site-editor", label: t("Site editor (logo)", "Éditeur du site (logo)"), icon: "store", section: system },
      { key: "content", href: "/admin/content", label: t("Site content", "Contenu du site"), icon: "listings", section: system },
      { key: "corporate-insurance", href: "/admin/corporate-insurance", label: t("Corporate insurance", "Assurance de l'entreprise"), icon: "insurance", section: system },
      { key: "growth", href: "/agents", label: t("AI growth team", "Équipe de croissance IA"), icon: "sparkle", section: system },
      { key: "ai", href: "/admin/ai", label: t("All AI agents", "Tous les agents IA"), icon: "sparkle", section: system },
      { key: "staff", href: "/admin/staff", label: t("Staff roles", "Rôles du personnel"), icon: "team", section: system },
      { key: "launch", href: "/admin/launch", label: t("Clear data for launch", "Effacer les données avant le lancement"), icon: "block", section: system },
    ],
  };
}

/** The staff menu only appears for staff; every staff page still checks roles itself. */
async function StaffSide() {
  const user = await getCurrentUser();
  if (!user) return null;
  const roles = await myStaffRoles(user.id).catch(() => []);
  if (roles.length === 0) return null;
  const fr = await staffFr();
  const props: DashNavProps = { ...nav(fr), contexts: [{ id: "staff", name: fr ? "Personnel" : "Staff", sub: roles.join(", ").replace(/_/g, " ") }] };
  return (
    <Suspense fallback={<DashNavView {...props} path="" current={null} />}>
      <DashNav {...props} />
    </Suspense>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <DashboardShell side={<Suspense fallback={<div className="h-14 lg:h-80" />}><StaffSide /></Suspense>} notice={<Suspense fallback={null}><SchemaBanner /></Suspense>}>
      {children}
    </DashboardShell>
  );
}
