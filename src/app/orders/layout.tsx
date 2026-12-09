import { DashboardShell } from "@/components/dashboard/shell";
import { AccountSide } from "@/components/dashboard/account-side";

export default function Layout({ children }: LayoutProps<"/orders">) {
  return <DashboardShell side={<AccountSide />}>{children}</DashboardShell>;
}
