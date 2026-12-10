"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { acceptInvitation } from "@/modules/vendors/team";

export async function acceptAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  if (!/^[0-9a-f]{48}$/.test(token)) redirect("/sell");
  await requireUser(`/join/${token}`);
  const r = await acceptInvitation(token);
  if (r.ok) redirect(`/sell?store=${r.orgId}`);
  redirect(`/join/${token}?error=${r.error}`);
}
