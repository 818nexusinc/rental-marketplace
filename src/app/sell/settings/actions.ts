"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { locateStore } from "@/modules/geo/stores";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

export async function saveDetailsAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/settings");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/settings?store=${orgId}&notice=not_allowed`);
  const get = (k: string) => String(form.get(k) ?? "").slice(0, 500);
  const { data, error } = await (await createSupabaseServerClient()).rpc("update_store_details", {
    p_org: orgId, p_display_name: get("displayName"), p_bio: get("bio"), p_line1: get("line1"), p_line2: get("line2"), p_city: get("city"), p_postal_code: get("postalCode"),
  });
  if (error) {
    const code = ["display_name_required", "region_not_open", "address_required", "not_allowed"].find((k) => error.message.includes(k)) ?? "failed";
    redirect(`/sell/settings?store=${orgId}&notice=${code}`);
  }
  if (data === true) await locateStore(orgId);
  if (store!.handle) updateTag(`storefront:${store!.handle}`);
  updateTag("listings");
  revalidatePath("/sell/settings");
  redirect(`/sell/settings?store=${orgId}&notice=${data === true ? "saved_moved" : "saved"}`);
}
