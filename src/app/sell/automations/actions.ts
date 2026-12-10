"use server";

import { refuseContact } from "@/modules/messages/guard";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { deleteAutomation, isTrigger, saveAutomation } from "@/modules/vendors/automations";
import { listMyOrganizations } from "@/modules/vendors/service";

async function storeFor(form: FormData) {
  const user = await requireUser("/sell/automations");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/automations");
  return store;
}

export async function saveAutomationAction(form: FormData): Promise<void> {
  const store = await storeFor(form);
  const id = String(form.get("id") ?? "");
  const trigger = form.get("trigger");
  const only = String(form.get("onlyKind") ?? "");
  if (!isTrigger(trigger)) redirect(`/sell/automations?store=${store.id}&notice=failed`);
  if (await refuseContact([String(form.get("message") ?? "")], true, "automation")) redirect(`/sell/automations?store=${store.id}&notice=contact_blocked`);
  const error = await saveAutomation(store.id, {
    id: /^[0-9a-f-]{36}$/.test(id) ? id : null, trigger: trigger as never, onlyKind: only === "rental" || only === "sale" ? only : null,
    message: String(form.get("message") ?? "").slice(0, 1000), enabled: form.get("enabled") === "on",
  });
  revalidatePath("/sell/automations");
  redirect(`/sell/automations?store=${store.id}&notice=${error ?? "saved"}`);
}

export async function deleteAutomationAction(form: FormData): Promise<void> {
  const store = await storeFor(form);
  const id = String(form.get("id") ?? "");
  const error = /^[0-9a-f-]{36}$/.test(id) ? await deleteAutomation(id) : "failed";
  revalidatePath("/sell/automations");
  redirect(`/sell/automations?store=${store.id}&notice=${error ?? "deleted"}`);
}
