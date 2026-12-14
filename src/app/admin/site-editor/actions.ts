"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { DEFAULT_BRAND, siteSettings, type Brand } from "@/modules/content/content";
import { PHOTO_MIME, sniffPhotoType } from "@/modules/listings/photos";

function done(notice: string): never {
  updateTag("content");
  redirect(`/admin/site-editor?notice=${notice}`);
}

async function owner() {
  const { roles } = await requireStaff("/admin/site-editor");
  if (!hasAny(roles, ["admin", "super_admin"])) done("not_authorized");
}

async function saveBrand(brand: Brand) {
  const { error } = await (await createSupabaseServerClient()).rpc("save_site_setting", { p_key: "brand", p_value: brand });
  if (error) done(error.message.includes("unknown_setting") ? "needs_migration" : "failed");
}

const clip = (v: FormDataEntryValue | null, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Name and tagline, in English and French. */
export async function saveBrandTextAction(form: FormData) {
  await owner();
  const cur = (await siteSettings()).brand;
  const next: Brand = {
    ...cur,
    name_en: clip(form.get("name_en"), 40) || DEFAULT_BRAND.name_en,
    name_fr: clip(form.get("name_fr"), 40) || DEFAULT_BRAND.name_fr,
    tagline_en: clip(form.get("tagline_en"), 160) || DEFAULT_BRAND.tagline_en,
    tagline_fr: clip(form.get("tagline_fr"), 160) || DEFAULT_BRAND.tagline_fr,
    show_name: form.get("show_name") === "on",
  };
  await saveBrand(next);
  done("saved");
}

/** A PNG, JPEG or WebP logo up to 1 MB. SVG is refused: it can carry scripts. */
export async function saveLogoAction(form: FormData) {
  await owner();
  const cur = (await siteSettings()).brand;
  const db = createSupabaseAdminClient();
  if (form.get("remove") === "1") {
    if (cur.logo_path) await db.storage.from("site-assets").remove([cur.logo_path]);
    await saveBrand({ ...cur, logo_path: null, show_name: true });
    done("logo_removed");
  }
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) done("logo_missing");
  if (file.size > 1_000_000) done("logo_too_big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffPhotoType(bytes);
  if (!type) done("logo_type");
  const path = `brand/logo-${Date.now().toString(36)}.${type}`;
  const up = await db.storage.from("site-assets").upload(path, bytes, { contentType: PHOTO_MIME[type], upsert: false, cacheControl: "31536000" });
  if (up.error) done(/bucket/i.test(up.error.message) ? "needs_migration" : "failed");
  await saveBrand({ ...cur, logo_path: path });
  if (cur.logo_path) await db.storage.from("site-assets").remove([cur.logo_path]);
  done("logo_saved");
}
