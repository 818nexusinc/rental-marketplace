"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { closeAccount, setRetentionPolicy } from "@/modules/privacy/closure";

export async function closeAccountAction(form: FormData): Promise<void> {
  const { user } = await requireStaff("/admin/privacy");
  const id = String(form.get("requestId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id) || form.get("confirm") !== "on") redirect("/admin/privacy?notice=confirm");
  const result = await closeAccount(user.id, id, String(form.get("note") ?? "").slice(0, 1000));
  revalidatePath("/admin/privacy");
  redirect(`/admin/privacy?notice=${result}`);
}

export async function retentionAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/privacy");
  if (!roles.includes("super_admin")) redirect("/admin/privacy?notice=not_authorized");
  const kind = String(form.get("kind") ?? "");
  const days = Number(form.get("days"));
  if (!Number.isInteger(days) || days < 30 || days > 3650) redirect("/admin/privacy?notice=invalid_days");
  const error = await setRetentionPolicy(user.id, kind, days, form.get("enabled") === "1");
  revalidatePath("/admin/privacy");
  redirect(`/admin/privacy?notice=${error ?? "retention_saved"}`);
}
