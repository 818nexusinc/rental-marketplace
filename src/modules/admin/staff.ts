import "server-only";
import { notFound } from "next/navigation";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type StaffRole = "support" | "insurance_ops" | "claims_reviewer" | "compliance" | "finance" | "admin" | "super_admin";

/** The signed-in user's staff roles (RLS: a user can read their own). */
export async function myStaffRoles(userId: string): Promise<StaffRole[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("staff_roles").select("role").eq("profile_id", userId);
  return (data ?? []).map((r) => r.role as StaffRole);
}

export const CAN_REFUND: StaffRole[] = ["finance", "admin", "super_admin"];
export const CAN_CAPTURE: StaffRole[] = ["claims_reviewer", "finance", "admin", "super_admin"];

export function hasAny(roles: StaffRole[], allowed: StaffRole[]) {
  return roles.some((r) => allowed.includes(r));
}

/** Staff pages 404 for everyone else, so they don't reveal that they exist. */
export async function requireStaff(returnTo: string): Promise<{ user: CurrentUser; roles: StaffRole[] }> {
  const user = await requireUser(returnTo);
  const roles = await myStaffRoles(user.id);
  if (roles.length === 0) notFound();
  return { user, roles };
}

export const CAN_REVIEW_INSURANCE: StaffRole[] = ["insurance_ops", "compliance", "admin", "super_admin"];
export const CAN_MODERATE_REVIEWS: StaffRole[] = ["support", "compliance", "admin", "super_admin"];

export const ALL_STAFF_ROLES: StaffRole[] = ["support", "insurance_ops", "claims_reviewer", "compliance", "finance", "admin", "super_admin"];
export const isStaffRole = (v: unknown): v is StaffRole => typeof v === "string" && (ALL_STAFF_ROLES as string[]).includes(v);
