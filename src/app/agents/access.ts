import "server-only";
import { notFound } from "next/navigation";
import { hasAny, myStaffRoles, requireStaff } from "@/modules/admin/staff";

/** The growth team is the owner's: admins and super admins only. Everyone else gets a 404. */
export async function requireOwner(returnTo: string) {
  const { user, roles } = await requireStaff(returnTo);
  if (!hasAny(roles, ["admin", "super_admin"])) notFound();
  return user;
}

export async function isOwner(userId: string) {
  return hasAny(await myStaffRoles(userId).catch(() => []), ["admin", "super_admin"]);
}
