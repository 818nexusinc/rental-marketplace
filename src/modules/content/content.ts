import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface SitePage { id: string; kind: "page" | "post"; slug: string; title_en: string; title_fr: string; body_en: string; body_fr: string; meta_description_en: string | null; meta_description_fr: string | null; is_published: boolean; published_at: string | null; updated_at: string }
export interface Faq { id: string; question_en: string; question_fr: string; answer_en: string; answer_fr: string; sort: number; category: { slug: string } | null }
export interface Collection { id: string; slug: string; title_en: string; title_fr: string; description_en: string | null; description_fr: string | null; rule: string; share_codes: string[]; category_slug: string | null; show_on_home: boolean; sort: number; is_published: boolean }
export interface Banner { title_en: string; title_fr: string; text_en?: string; text_fr?: string; href?: string; tone?: "rent" | "buy" | "give" | "ink" }
export interface NavLink { label_en: string; label_fr: string; href: string }
export interface SeoDefaults { title_en: string; title_fr: string; description_en: string; description_fr: string }
export type Theme = "none" | "winter" | "spring" | "summer" | "autumn" | "holiday";
/** Site name, tagline and logo (Site editor). logo_path is in the public site-assets bucket. */
export interface Brand { name_en: string; name_fr: string; tagline_en: string; tagline_fr: string; logo_path: string | null; show_name: boolean }
export interface SiteSettings { banners: Banner[]; theme: Theme; nav_header: NavLink[]; nav_footer: NavLink[]; social: Record<string, string>; seo: SeoDefaults; brand: Brand }

export const DEFAULT_BRAND: Brand = {
  name_en: "Pluvo", name_fr: "Pluvo",
  tagline_en: "Rent, buy, give away or ask for things with checked members and local stores across New Brunswick.",
  tagline_fr: "Louez, achetez, donnez ou demandez auprès de membres vérifiés et de boutiques locales partout au Nouveau-Brunswick.",
  logo_path: null, show_name: true,
};

const DEFAULTS: SiteSettings = { banners: [], theme: "none", nav_header: [], nav_footer: [], social: {}, brand: DEFAULT_BRAND,
  seo: { title_en: "Pluvo", title_fr: "Pluvo", description_en: "", description_fr: "" } };

export async function siteSettings(): Promise<SiteSettings> {
  "use cache";
  cacheTag("content");
  cacheLife("hours");
  const { data, error } = await createSupabasePublicClient().from("site_settings").select("key, value");
  const out = { ...DEFAULTS } as Record<string, unknown>;
  if (error) return DEFAULTS; // database not migrated yet: plain defaults
  for (const r of data ?? []) out[r.key as string] = r.value;
  const saved = (out.brand as Partial<Brand> | undefined) ?? {};
  // The pre-Pluvo working name (0074's starting row) counts as "not set": the Pluvo defaults apply.
  const legacy = saved.name_en === "Rental Marketplace" && !saved.logo_path;
  out.brand = legacy ? DEFAULT_BRAND : { ...DEFAULT_BRAND, ...saved };
  return out as unknown as SiteSettings;
}

export async function publishedPages(kind: "page" | "post"): Promise<SitePage[]> {
  "use cache";
  cacheTag("content");
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().from("site_pages").select("*").eq("kind", kind).eq("is_published", true)
    .order(kind === "post" ? "published_at" : "title_en", { ascending: kind !== "post" }).limit(200);
  return (data ?? []) as SitePage[];
}

export async function pageBySlug(slug: string): Promise<SitePage | null> {
  "use cache";
  cacheTag("content");
  cacheLife("hours");
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data } = await createSupabasePublicClient().from("site_pages").select("*").eq("slug", slug).eq("is_published", true).maybeSingle();
  return (data as SitePage | null) ?? null;
}

export async function publishedFaqs(categorySlug?: string | null): Promise<Faq[]> {
  "use cache";
  cacheTag("content");
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().from("faqs").select("id, question_en, question_fr, answer_en, answer_fr, sort, category:categories(slug)")
    .eq("is_published", true).order("sort").limit(200);
  const all = (data ?? []) as unknown as Faq[];
  return categorySlug === undefined ? all : all.filter((f) => (categorySlug ? f.category?.slug === categorySlug : !f.category));
}

export async function publishedCollections(): Promise<Collection[]> {
  "use cache";
  cacheTag("content");
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().from("collections").select("*").eq("is_published", true).order("sort").limit(50);
  return (data ?? []) as Collection[];
}

export async function collectionCodes(slug: string, limit = 12): Promise<string[]> {
  "use cache";
  cacheTag("content");
  cacheTag("listings");
  cacheLife("minutes");
  const { data } = await createSupabasePublicClient().rpc("collection_codes", { p_slug: slug, p_limit: limit });
  return (data ?? []) as string[];
}
