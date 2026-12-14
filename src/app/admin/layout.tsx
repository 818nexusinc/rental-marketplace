import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard/shell";
import { DashNav, DashNavView, type DashNavProps } from "@/components/dashboard/dash-nav";
import { myStaffRoles } from "@/modules/admin/staff";

const NAV: DashNavProps = {
  label: "Staff menu",
  items: [
    { key: "overview", href: "/admin", label: "Overview", icon: "overview", exact: true },
    { key: "approvals", href: "/admin/approvals", label: "Listing and store approvals", icon: "listings", section: "Review queues" },
    { key: "users", href: "/admin/users", label: "People and stores", icon: "team", section: "Review queues" },
    { key: "reports", href: "/admin/reports", label: "Reports", icon: "overview", section: "System" },
    { key: "plans", href: "/admin/plans", label: "Plans, commission, sign-up", icon: "quote", section: "System" },
    { key: "insurance", href: "/admin/insurance", label: "Insurance certificates", icon: "insurance", section: "Review queues" },
    { key: "catalog", href: "/admin/catalog", label: "Catalog and filters", icon: "listings", section: "Review queues" },
    { key: "documents", href: "/admin/documents", label: "Licences and permits", icon: "quote", section: "Review queues" },
    { key: "reviews", href: "/admin/reviews", label: "Store reviews", icon: "reviews", section: "Review queues" },
    { key: "ratings", href: "/admin/ratings", label: "Customer ratings", icon: "ratings", section: "Review queues" },
    { key: "privacy", href: "/admin/privacy", label: "Privacy requests", icon: "privacy", section: "Review queues" },
    { key: "emails", href: "/admin/emails", label: "Emails sent", icon: "emails", section: "System" },
    { key: "jobs", href: "/admin/jobs", label: "Scheduled jobs", icon: "jobs", section: "System" },
    { key: "marketing", href: "/admin/marketing", label: "Marketing", icon: "sparkle", section: "System" },
    { key: "content", href: "/admin/content", label: "Site content", icon: "listings", section: "System" },
    { key: "corporate-insurance", href: "/admin/corporate-insurance", label: "Corporate insurance", icon: "insurance", section: "System" },
    { key: "growth", href: "/agents", label: "AI growth team", icon: "sparkle", section: "System" },
    { key: "ai", href: "/admin/ai", label: "All AI agents", icon: "sparkle", section: "System" },
    { key: "staff", href: "/admin/staff", label: "Staff roles", icon: "team", section: "System" },
  ],
};

/** The staff menu only appears for staff; every staff page still checks roles itself. */
async function StaffSide() {
  const user = await getCurrentUser();
  if (!user) return null;
  const roles = await myStaffRoles(user.id).catch(() => []);
  if (roles.length === 0) return null;
  const props: DashNavProps = { ...NAV, contexts: [{ id: "staff", name: "Staff", sub: roles.join(", ").replace(/_/g, " ") }] };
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
