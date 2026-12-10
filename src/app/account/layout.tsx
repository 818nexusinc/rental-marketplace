import { Suspense } from "react";
import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { DashboardShell } from "@/components/dashboard/shell";
import { AccountSide } from "@/components/dashboard/account-side";

export default function Layout({ children }: LayoutProps<"/account">) {
  return <DashboardShell side={<AccountSide />} notice={<Suspense fallback={null}><SchemaBanner /></Suspense>}>{children}</DashboardShell>;
}
