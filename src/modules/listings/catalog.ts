import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface CatalogProduct { id: string; title: string; brand: string | null; model: string | null; description: string; suggested_daily_cents: number | null; category: { slug: string; name_en: string; name_fr: string } | null; is_active: boolean }
export interface CatalogRequest { id: string; title: string; brand: string | null; model: string | null; note: string | null; status: string; staff_note: string | null; created_at: string; organizations?: { display_name: string } }
export interface CategoryFilter { id: string; key: string; label_en: string; label_fr: string; options: string[]; category_slug: string }

export async function searchCatalog(q: string, includeInactive = false): Promise<CatalogProduct[]> {
  let query = (await createSupabaseServerClient()).from("catalog_products")
    .select("id, title, brand, model, description, suggested_daily_cents, is_active, category:categories(slug, name_en, name_fr)").order("title").limit(60);
  if (!includeInactive) query = query.eq("is_active", true);
  const term = q.trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (term) query = query.or(`title.ilike.%${term}%,brand.ilike.%${term}%,model.ilike.%${term}%`);
  const { data } = await query;
  return (data ?? []) as unknown as CatalogProduct[];
}

export async function getCatalogProduct(id: string): Promise<CatalogProduct | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await (await createSupabaseServerClient()).from("catalog_products")
    .select("id, title, brand, model, description, suggested_daily_cents, is_active, category:categories(slug, name_en, name_fr)").eq("id", id).maybeSingle();
  return (data as unknown as CatalogProduct | null) ?? null;
}

export async function listCatalogRequests(organizationId?: string): Promise<CatalogRequest[]> {
  let q = (await createSupabaseServerClient()).from("catalog_requests")
    .select("id, title, brand, model, note, status, staff_note, created_at, organizations(display_name)").order("created_at", { ascending: false }).limit(100);
  q = organizationId ? q.eq("organization_id", organizationId) : q.eq("status", "open");
  const { data } = await q;
  return (data ?? []) as unknown as CatalogRequest[];
}

/** All category filters, or one category's (public). */
export async function categoryFilters(categorySlug?: string): Promise<CategoryFilter[]> {
  let q = createSupabasePublicClient().from("category_filters").select("id, key, label_en, label_fr, options, sort, categories!inner(slug)").order("sort");
  if (categorySlug) q = q.eq("categories.slug", categorySlug);
  const { data } = await q;
  return ((data ?? []) as unknown as (CategoryFilter & { categories: { slug: string } })[]).map((f) => ({ ...f, category_slug: f.categories.slug }));
}

export async function listingAttachments(shareCode: string): Promise<{ id: string; title: string; path: string; bytes: number }[]> {
  const { data } = await createSupabasePublicClient().rpc("listing_attachments", { p_share_code: shareCode });
  return (data ?? []) as { id: string; title: string; path: string; bytes: number }[];
}

export async function lowStock(organizationId: string): Promise<{ product_id: string; title: string; available: number; threshold: number }[]> {
  const { data } = await (await createSupabaseServerClient()).rpc("low_stock_listings", { p_org: organizationId });
  return (data ?? []) as { product_id: string; title: string; available: number; threshold: number }[];
}

export async function productCodes(productId: string): Promise<{ sku: string | null; barcode: string | null; low_stock_threshold: number | null; attributes: Record<string, string> }> {
  const { data } = await (await createSupabaseServerClient()).from("products").select("sku, barcode, low_stock_threshold, attributes").eq("id", productId).maybeSingle();
  return { sku: data?.sku ?? null, barcode: data?.barcode ?? null, low_stock_threshold: data?.low_stock_threshold ?? null, attributes: (data?.attributes ?? {}) as Record<string, string> };
}
