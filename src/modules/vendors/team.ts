import "server-only";
import { siteUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendEmail } from "@/modules/notifications/email";
import type { InvitableRole } from "./team-roles";
import { roleLabel } from "./team-roles";

export interface TeamMember { profile_id: string; display_name: string; role: string; email: string | null; joined_at: string; is_me: boolean }
export interface OpenInvitation { id: string; email: string; role: string; created_at: string; expires_at: string }

const KNOWN = ["not_allowed", "role_not_allowed", "invalid_email", "already_member", "too_many_invitations", "team_full",
  "not_found", "owner_stays", "no_longer_valid", "wrong_account", "not_signed_in"] as const;
export type TeamError = (typeof KNOWN)[number] | "failed";
const known = (m: string): TeamError => (KNOWN as readonly string[]).find((k) => m.includes(k)) as TeamError | undefined ?? "failed";

export async function storeTeam(orgId: string): Promise<TeamMember[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("store_team", { p_org: orgId });
  if (error) throw new Error(error.message);
  return (data ?? []) as TeamMember[];
}

/** Open invitations (RLS: the owner only). */
export async function openInvitations(orgId: string): Promise<OpenInvitation[]> {
  const { data } = await (await createSupabaseServerClient()).from("store_invitations")
    .select("id, email, role, created_at, expires_at").eq("organization_id", orgId)
    .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
  return (data ?? []) as OpenInvitation[];
}

export const invitationUrl = (token: string) => `${siteUrl().replace(/\/$/, "")}/join/${token}`;

/** Creates the invitation (owner only, checked in the database) and emails it when email is on. */
export async function inviteToStore(input: { orgId: string; storeName: string; inviterName: string; email: string; role: InvitableRole; locale: string }):
  Promise<{ ok: true; url: string } | { ok: false; error: TeamError }> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("create_store_invitation", { p_org: input.orgId, p_email: input.email, p_role: input.role });
  if (error || typeof data !== "string") return { ok: false, error: known(error?.message ?? "") };
  const url = invitationUrl(data);
  const fr = input.locale === "fr-CA";
  // The invitee may not have an account yet: email the address directly, in the inviter's language.
  void sendEmail({
    dedupeKey: `store_invitation:${input.orgId}:${input.email}:${data.slice(0, 12)}`,
    to: { profile_id: null, email: input.email, display_name: "", locale: input.locale },
    email: { template: "store_invitation", storeName: input.storeName, inviterName: input.inviterName, role: roleLabel(input.role, fr), url },
    relatedType: "organization", relatedId: input.orgId,
  });
  return { ok: true, url };
}

async function call(fn: string, args: Record<string, unknown>): Promise<TeamError | null> {
  const { error } = await (await createSupabaseServerClient()).rpc(fn, args);
  return error ? known(error.message) : null;
}

export const revokeInvitation = (id: string) => call("revoke_store_invitation", { p_id: id });
export const setMemberRole = (orgId: string, profileId: string, role: InvitableRole) =>
  call("set_store_member_role", { p_org: orgId, p_profile: profileId, p_role: role });
export const removeMember = (orgId: string, profileId: string) => call("remove_store_member", { p_org: orgId, p_profile: profileId });

export interface InvitationPreview { store_name: string; role: string; status: "open" | "accepted" | "revoked" | "expired"; email_matches: boolean }
export async function previewInvitation(token: string): Promise<InvitationPreview | null> {
  const { data } = await (await createSupabaseServerClient()).rpc("store_invitation_preview", { p_token: token });
  return ((data ?? []) as InvitationPreview[])[0] ?? null;
}

export async function acceptInvitation(token: string): Promise<{ ok: true; orgId: string } | { ok: false; error: TeamError }> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("accept_store_invitation", { p_token: token });
  return error ? { ok: false, error: known(error.message) } : { ok: true, orgId: String(data) };
}
