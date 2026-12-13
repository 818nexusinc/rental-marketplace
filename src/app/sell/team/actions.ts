"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listMyOrganizations } from "@/modules/vendors/service";
import { inviteToStore, removeMember, revokeInvitation, setMemberRole } from "@/modules/vendors/team";
import { isInvitableRole, normaliseEmail } from "@/modules/vendors/team-roles";

const uuid = (v: FormDataEntryValue | null) => { const s = String(v ?? ""); return /^[0-9a-f-]{36}$/.test(s) ? s : null; };

async function ownStore(form: FormData) {
  const user = await requireUser("/sell/team");
  const orgId = uuid(form.get("organizationId"));
  const store = orgId ? (await listMyOrganizations(user.id)).find((s) => s.id === orgId) : undefined;
  if (!store) redirect("/sell/team");
  return { user, store };
}

const back = (orgId: string, notice: string, extra = "") => redirect(`/sell/team?store=${orgId}&notice=${notice}${extra}`);

export async function inviteAction(form: FormData): Promise<void> {
  const { user, store } = await ownStore(form);
  const email = normaliseEmail(form.get("email"));
  const role = form.get("role");
  if (!email) back(store.id, "invalid_email");
  if (!isInvitableRole(role)) back(store.id, "role_not_allowed");
  const r = await inviteToStore({ orgId: store.id, storeName: store.display_name, inviterName: user.displayName, email: email!, role: role as never, locale: user.locale });
  revalidatePath("/sell/team");
  if (!r.ok) back(store.id, r.error);
  else back(store.id, "invited", `&link=${encodeURIComponent(r.url)}`);
}

export async function revokeAction(form: FormData): Promise<void> {
  const { store } = await ownStore(form);
  const id = uuid(form.get("invitationId"));
  const error = id ? await revokeInvitation(id) : "not_found";
  revalidatePath("/sell/team");
  back(store.id, error ?? "revoked");
}

export async function roleAction(form: FormData): Promise<void> {
  const { store } = await ownStore(form);
  const profile = uuid(form.get("profileId"));
  const role = form.get("role");
  if (!profile || !isInvitableRole(role)) back(store.id, "role_not_allowed");
  const error = await setMemberRole(store.id, profile!, role as never);
  revalidatePath("/sell/team");
  back(store.id, error ?? "role_changed");
}

export async function removeAction(form: FormData): Promise<void> {
  const { user, store } = await ownStore(form);
  const profile = uuid(form.get("profileId"));
  const error = profile ? await removeMember(store.id, profile) : "not_found";
  revalidatePath("/sell/team");
  if (!error && profile === user.id) redirect("/sell");
  back(store.id, error ?? "removed");
}
