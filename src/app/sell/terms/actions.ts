"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { refuseContact } from "@/modules/messages/guard";
import { listMyOrganizations } from "@/modules/vendors/service";

async function myStore(form: FormData) {
  const user = await requireUser("/sell/terms");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/terms");
  return store;
}
const back = (orgId: string, n: string): never => { revalidatePath("/sell/terms"); redirect(`/sell/terms?store=${orgId}&notice=${n}`); };

export async function publishAgreementAction(form: FormData) {
  const store = await myStore(form);
  if (store.role !== "owner") back(store.id, "owner_only");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const body = String(form.get("body") ?? "").trim().slice(0, 20000);
  if (title.length < 3 || body.length < 50) back(store.id, "too_short");
  if (await refuseContact([title, body], false, "store")) back(store.id, "contact_blocked");
  const { error } = await (await createSupabaseServerClient()).rpc("publish_store_agreement", { p_org: store.id, p_title: title, p_body: body });
  back(store.id, error ? "failed" : "published");
}

export async function withdrawAgreementAction(form: FormData) {
  const store = await myStore(form);
  if (store.role !== "owner") back(store.id, "owner_only");
  const { error } = await (await createSupabaseServerClient()).rpc("withdraw_store_agreement", { p_org: store.id });
  back(store.id, error ? "failed" : "withdrawn");
}

export async function checklistAction(form: FormData) {
  const store = await myStore(form);
  const stage = form.get("stage") === "pickup" ? "pickup" : "return";
  const items = String(form.get("items") ?? "").split("\n").map((s) => s.trim()).filter((s) => s.length > 1).slice(0, 20);
  if (await refuseContact(items, false, "store")) back(store.id, "contact_blocked");
  const { error } = await (await createSupabaseServerClient()).rpc("save_store_checklist", { p_org: store.id, p_stage: stage, p_items: items });
  back(store.id, error ? (error.code === "42501" ? "not_allowed" : "failed") : "checklist_saved");
}
