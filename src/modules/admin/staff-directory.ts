import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { StaffRole } from "./staff";

export interface StaffPerson { profile_id: string; display_name: string; email: string | null; roles: StaffRole[]; granted_at: string }

/** Super admins only (checked in the database). */
export async function staffDirectory(actor: string): Promise<StaffPerson[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("staff_directory", { p_actor: actor });
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffPerson[];
}

const known = (m: string) => ["not_authorized", "no_such_account", "last_super_admin", "not_found"].find((k) => m.includes(k)) ?? "failed";

export async function grantStaffRole(actor: string, email: string, role: StaffRole): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("grant_staff_role", { p_actor: actor, p_email: email, p_role: role });
  return error ? known(error.message) : null;
}

export async function revokeStaffRole(actor: string, profileId: string, role: StaffRole): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("revoke_staff_role", { p_actor: actor, p_profile: profileId, p_role: role });
  return error ? known(error.message) : null;
}
