"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isStaffRole, requireStaff } from "@/modules/admin/staff";
import { grantStaffRole, revokeStaffRole } from "@/modules/admin/staff-directory";
import { normaliseEmail } from "@/modules/vendors/team-roles";

export async function grantAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/staff");
  if (!roles.includes("super_admin")) redirect("/admin/staff?notice=not_authorized");
  const email = normaliseEmail(form.get("email"));
  const role = form.get("role");
  if (!email || !isStaffRole(role)) redirect("/admin/staff?notice=invalid");
  const error = await grantStaffRole(user.id, email!, role as never);
  revalidatePath("/admin/staff");
  redirect(`/admin/staff?notice=${error ?? "granted"}`);
}

export async function revokeAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/staff");
  if (!roles.includes("super_admin")) redirect("/admin/staff?notice=not_authorized");
  const profile = String(form.get("profileId") ?? "");
  const role = form.get("role");
  if (!/^[0-9a-f-]{36}$/.test(profile) || !isStaffRole(role)) redirect("/admin/staff?notice=invalid");
  const error = await revokeStaffRole(user.id, profile, role as never);
  revalidatePath("/admin/staff");
  redirect(`/admin/staff?notice=${error ?? "revoked"}`);
}
