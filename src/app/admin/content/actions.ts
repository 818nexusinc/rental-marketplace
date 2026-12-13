"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const s = (f: FormData, k: string, n: number) => String(f.get(k) ?? "").trim().slice(0, n);
const uuidOrNull = (v: string) => (/^[0-9a-f-]{36}$/.test(v) ? v : null);
const slugify = (v: string) => v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
function done(n: string, tab: string): never { updateTag("content"); updateTag("sitemap"); redirect(`/admin/content?tab=${tab}&notice=${n}`); }
async function rpc(name: string, args: Record<string, unknown>) {
  const { error } = await (await createSupabaseServerClient()).rpc(name, args);
  return error ? (error.code === "42501" ? "not_allowed" : error.code === "23505" ? "slug_taken" : "invalid") : null;
}

export async function savePageAction(f: FormData) {
  await requireStaff("/admin/content");
  const kind = f.get("kind") === "post" ? "post" : "page";
  const error = await rpc("save_site_page", { p_id: uuidOrNull(s(f, "id", 40)), p_kind: kind, p_slug: slugify(s(f, "slug", 80) || s(f, "titleEn", 120)),
    p_title_en: s(f, "titleEn", 120), p_title_fr: s(f, "titleFr", 120), p_body_en: s(f, "bodyEn", 50000), p_body_fr: s(f, "bodyFr", 50000),
    p_meta_en: s(f, "metaEn", 160), p_meta_fr: s(f, "metaFr", 160), p_published: f.get("published") === "on" });
  done(error ?? "saved", "pages");
}

export async function saveFaqAction(f: FormData) {
  await requireStaff("/admin/content");
  const error = await rpc("save_faq", { p_id: uuidOrNull(s(f, "id", 40)), p_category: s(f, "category", 60), p_q_en: s(f, "qEn", 200), p_q_fr: s(f, "qFr", 200),
    p_a_en: s(f, "aEn", 4000), p_a_fr: s(f, "aFr", 4000), p_sort: Math.trunc(Number(f.get("sort") ?? 0)) || 0, p_published: f.get("published") !== "off", p_delete: f.get("delete") === "1" });
  done(error ?? "saved", "faq");
}

export async function saveCollectionAction(f: FormData) {
  await requireStaff("/admin/content");
  const codes = s(f, "codes", 2000).split(/[\s,]+/).map((c) => c.replace(/.*\/l\//, "")).filter((c) => /^[A-Za-z0-9_-]{4,32}$/.test(c)).slice(0, 48);
  const error = await rpc("save_collection", { p_id: uuidOrNull(s(f, "id", 40)), p_slug: slugify(s(f, "slug", 60) || s(f, "titleEn", 80)), p_title_en: s(f, "titleEn", 80),
    p_title_fr: s(f, "titleFr", 80), p_desc_en: s(f, "descEn", 300), p_desc_fr: s(f, "descFr", 300), p_rule: s(f, "rule", 20), p_codes: codes,
    p_category: s(f, "category", 60), p_home: f.get("home") === "on", p_sort: Math.trunc(Number(f.get("sort") ?? 0)) || 0, p_published: true, p_delete: f.get("delete") === "1" });
  done(error ?? "saved", "collections");
}

export async function saveSettingsAction(f: FormData) {
  await requireStaff("/admin/content");
  const rows = (prefix: string, n: number, keys: string[]) => Array.from({ length: n }, (_, i) => Object.fromEntries(keys.map((k) => [k, s(f, `${prefix}${i}_${k}`, 300)])))
    .filter((r) => Object.values(r).some(Boolean));
  const localHref = (h: string) => (/^\/(?!\/)[^\s]*$/.test(h) || /^https:\/\/[^\s]+$/.test(h) ? h : "");
  const banners = rows("b", 3, ["title_en", "title_fr", "text_en", "text_fr", "href", "tone"]).filter((b) => b.title_en && b.title_fr)
    .map((b) => ({ ...b, href: localHref(b.href), tone: ["rent", "buy", "give", "ink"].includes(b.tone) ? b.tone : "ink" }));
  const nav = (p: string) => rows(p, 4, ["label_en", "label_fr", "href"]).filter((x) => x.label_en && x.label_fr && localHref(x.href)).map((x) => ({ ...x, href: localHref(x.href) }));
  const social = Object.fromEntries(["facebook", "instagram", "tiktok", "youtube", "linkedin", "x"].map((k) => [k, s(f, `social_${k}`, 200)]).filter(([, v]) => /^https:\/\/[^\s]+$/.test(v)));
  const theme = ["none", "winter", "spring", "summer", "autumn", "holiday"].includes(s(f, "theme", 10)) ? s(f, "theme", 10) : "none";
  const seo = { title_en: s(f, "seo_title_en", 70), title_fr: s(f, "seo_title_fr", 70), description_en: s(f, "seo_desc_en", 160), description_fr: s(f, "seo_desc_fr", 160) };
  for (const [key, value] of [["banners", banners], ["nav_header", nav("h")], ["nav_footer", nav("f")], ["social", social], ["theme", theme], ["seo", seo]] as const) {
    const error = await rpc("save_site_setting", { p_key: key, p_value: value });
    if (error) done(error, "site");
  }
  done("saved", "site");
}

export async function refreshSitemapAction() {
  await requireStaff("/admin/content");
  updateTag("sitemap");
  updateTag("listings");
  redirect("/admin/content?tab=site&notice=sitemap");
}
