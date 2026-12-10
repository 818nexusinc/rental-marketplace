"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { measure } from "@/modules/shipping/prep";
import { listMyOrganizations } from "@/modules/vendors/service";

async function storeFor(form: FormData) {
  const user = await requireUser("/sell/shipping");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/shipping");
  return store;
}
const back = (orgId: string, n: string) => redirect(`/sell/shipping?store=${orgId}&notice=${n}`);

export async function addBoxAction(form: FormData): Promise<void> {
  const store = await storeFor(form);
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const [l, w, h] = [measure(form.get("length"), 300), measure(form.get("width"), 300), measure(form.get("height"), 300)];
  const empty = String(form.get("emptyWeight") ?? "").trim() ? measure(form.get("emptyWeight"), 70) : 0;
  if (!name || !l || !w || !h || empty == null) back(store.id, "invalid_box");
  const { error } = await (await createSupabaseServerClient()).from("packaging_profiles")
    .insert({ organization_id: store.id, name, length_cm: l, width_cm: w, height_cm: h, empty_weight_kg: empty });
  revalidatePath("/sell/shipping");
  back(store.id, error ? (error.code === "23505" ? "duplicate_box" : "not_allowed") : "box_added");
}

export async function deleteBoxAction(form: FormData): Promise<void> {
  const store = await storeFor(form);
  const id = String(form.get("boxId") ?? "");
  if (/^[0-9a-f-]{36}$/.test(id)) await (await createSupabaseServerClient()).from("packaging_profiles").delete().eq("id", id).eq("organization_id", store.id);
  revalidatePath("/sell/shipping");
  back(store.id, "box_deleted");
}

export async function saveItemAction(form: FormData): Promise<void> {
  const store = await storeFor(form);
  const productId = String(form.get("productId") ?? "");
  const box = String(form.get("boxId") ?? "");
  const weight = String(form.get("weight") ?? "").trim() ? measure(form.get("weight"), 70) : null;
  const canShip = form.get("canShip") === "on";
  if (!/^[0-9a-f-]{36}$/.test(productId)) back(store.id, "failed");
  if (canShip && (!/^[0-9a-f-]{36}$/.test(box) || weight == null)) back(store.id, "needs_measurements");
  const { error } = await (await createSupabaseServerClient()).from("product_shipping").upsert({
    product_id: productId, organization_id: store.id, can_ship: canShip, packaging_profile_id: /^[0-9a-f-]{36}$/.test(box) ? box : null,
    item_weight_kg: weight, fragile: form.get("fragile") === "on", updated_at: new Date().toISOString(),
  });
  revalidatePath("/sell/shipping");
  back(store.id, error ? "not_allowed" : "item_saved");
}
