"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { refuseContact } from "@/modules/messages/guard";
import { listMyOrganizations } from "@/modules/vendors/service";

export async function requestProductAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/catalog");
  const orgId = String(form.get("organizationId") ?? "");
  const back = (n: string): never => { revalidatePath("/sell/catalog"); redirect(`/sell/catalog?store=${orgId}&notice=${n}`); };
  if (!(await listMyOrganizations(user.id)).some((s) => s.id === orgId)) back("not_allowed");
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const brand = String(form.get("brand") ?? "").trim().slice(0, 60);
  const model = String(form.get("model") ?? "").trim().slice(0, 60);
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  if (title.length < 3) back("too_short");
  if (await refuseContact([title, brand, model, note], false, "listing")) back("contact_blocked");
  const { error } = await (await createSupabaseServerClient()).rpc("request_catalog_product", { p_org: orgId, p_title: title, p_brand: brand, p_model: model, p_note: note });
  back(error ? (error.message.includes("too_many") ? "too_many" : error.code === "42501" ? "not_allowed" : "failed") : "requested");
}
