"use server";

import { refuseContact } from "@/modules/messages/guard";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { locateStore } from "@/modules/geo/stores";
import { newPhotoPath, PHOTO_MIME, sniffPhotoType } from "@/modules/listings/photos";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

export async function saveDetailsAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/settings");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/settings?store=${orgId}&notice=not_allowed`);
  const get = (k: string) => String(form.get(k) ?? "").slice(0, 500);
  if (await refuseContact([get("displayName"), get("bio")], false, "store")) redirect(`/sell/settings?store=${orgId}&notice=contact_blocked`);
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

/** Store logo: a square image up to 1 MB (resized in the browser isn't required; the bucket caps size). */
export async function saveLogoAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/settings");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/settings?store=${orgId}&notice=not_allowed`);
  const db = await createSupabaseServerClient();
  if (form.get("remove") === "1") {
    await db.rpc("set_store_logo", { p_org: orgId, p_path: null });
  } else {
    const file = form.get("logo");
    if (!(file instanceof File) || file.size === 0) redirect(`/sell/settings?store=${orgId}&notice=logo_missing`);
    if ((file as File).size > 1_000_000) redirect(`/sell/settings?store=${orgId}&notice=logo_too_big`);
    const bytes = new Uint8Array(await (file as File).arrayBuffer());
    const type = sniffPhotoType(bytes);
    if (!type) redirect(`/sell/settings?store=${orgId}&notice=logo_type`);
    const path = newPhotoPath(orgId, type!);
    const up = await db.storage.from("vendor-logos").upload(path, bytes, { contentType: PHOTO_MIME[type!], upsert: false });
    if (up.error) redirect(`/sell/settings?store=${orgId}&notice=failed`);
    const { error } = await db.rpc("set_store_logo", { p_org: orgId, p_path: path });
    if (error) redirect(`/sell/settings?store=${orgId}&notice=failed`);
  }
  if (store!.handle) updateTag(`storefront:${store!.handle}`);
  revalidatePath("/sell/settings");
  redirect(`/sell/settings?store=${orgId}&notice=logo_saved`);
}
