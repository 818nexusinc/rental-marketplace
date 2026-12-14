import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PHOTO_MIME, newPhotoPath, type PhotoType } from "./photos";
import { LISTING_ERRORS, toSaveListingArgs, type ListingInput } from "./schema";

const BUCKET = "listing-photos";

export interface CategoryOption {
  slug: string;
  name_en: string;
  name_fr: string;
  examples_en: string | null;
  examples_fr: string | null;
  allowed_offer_types: ("rent" | "sale")[];
  listing_review_required: boolean;
  deposit_required: boolean;
}

/** The pilot categories in Dolly's ranked order. Public data, cached. */
export async function listCategories(): Promise<CategoryOption[]> {
  "use cache";
  cacheTag("categories");
  cacheLife("hours");
  const { data, error } = await createSupabasePublicClient()
    .from("categories")
    .select("slug, name_en, name_fr, examples_en, examples_fr, allowed_offer_types, listing_review_required, deposit_required")
    .not("pilot_rank", "is", null)
    .order("pilot_rank");
  if (error) throw new Error(`could not load categories: ${error.message}`);
  return (data ?? []) as CategoryOption[];
}

export type ListingStatus = "draft" | "pending_review" | "published" | "paused" | "rejected" | "archived";

export interface MyListing {
  id: string;
  title: string;
  description: string;
  condition: ListingInput["condition"];
  brand: string | null;
  model: string | null;
  status: ListingStatus;
  share_code: string;
  photo_paths: string[];
  updated_at: string;
  ex_rental?: boolean;
  sku?: string | null;
  category: { slug: string; name_en: string; name_fr: string } | null;
  offers: {
    offer_type: "rent" | "sale";
    is_active: boolean;
    daily_rate_cents: number | null;
    weekly_rate_cents: number | null;
    deposit_cents: number;
    min_rental_days: number;
    booking_mode: "instant" | "request";
    monthly_rate_cents: number | null;
    duration_discounts: { min_days: number; percent: number }[] | null;
    buffer_days: number | null;
    late_fee_per_day_cents: number | null;
    sale_price_cents: number | null;
  }[];
  pools: { quantity_on_hand: number }[];
}

const LISTING_COLUMNS = `id, title, description, condition, brand, model, status, share_code, photo_paths, updated_at, ex_rental, sku,
  category:categories(slug, name_en, name_fr),
  offers:product_offers(offer_type, is_active, daily_rate_cents, weekly_rate_cents, deposit_cents, min_rental_days, booking_mode, sale_price_cents, monthly_rate_cents, duration_discounts, buffer_days, late_fee_per_day_cents),
  pools:inventory_pools(quantity_on_hand)`;

/** A store's listings, newest first (archived ones left out). RLS limits this to members. */
/** The store's listings: everything in use, or the archived ones. Deleted listings never show. */
export async function listMyListings(organizationId: string, view: "active" | "archived" = "active"): Promise<MyListing[]> {
  const supabase = await createSupabaseServerClient();
  const base = supabase.from("products").select(LISTING_COLUMNS).eq("organization_id", organizationId).is("deleted_at", null);
  const { data, error } = await (view === "archived" ? base.eq("status", "archived") : base.neq("status", "archived"))
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`could not load listings: ${error.message}`);
  return (data ?? []) as unknown as MyListing[];
}

export async function getMyListing(organizationId: string, productId: string): Promise<MyListing | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products").select(LISTING_COLUMNS)
    .eq("organization_id", organizationId).eq("id", productId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`could not load listing: ${error.message}`);
  return (data as unknown as MyListing | null) ?? null;
}

export type SaveResult =
  | { ok: true; productId: string; shareCode: string; status: ListingStatus }
  | { ok: false; field?: string; message: string };

function knownError(message: string): { field?: string; message: string } | null {
  return LISTING_ERRORS[message] ?? null;
}

/** Creates or updates a listing with its offers and stock in one database transaction. */
export async function saveListing(v: ListingInput): Promise<SaveResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("save_listing", toSaveListingArgs(v)).single();
  if (error) {
    const known = knownError(error.message);
    if (known) return { ok: false, ...known };
    console.error("save_listing failed", error.code, error.message);
    return { ok: false, message: "Something went wrong saving your listing. Please try again." };
  }
  const row = data as { product_id: string; share_code: string; status: ListingStatus };
  return { ok: true, productId: row.product_id, shareCode: row.share_code, status: row.status };
}

export type StatusAction = "pause" | "resume" | "archive" | "restore";

/** How many archived listings a store has (for the Archived tab). */
export async function countArchivedListings(organizationId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("products").select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId).eq("status", "archived").is("deleted_at", null);
  return count ?? 0;
}

/** Which of these listings can be deleted (never rented, bought or given away). Checked in the database. */
export async function deletableListings(productIds: string[]): Promise<Set<string>> {
  if (!productIds.length) return new Set();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("deletable_listings", { p_ids: productIds });
  if (error) { console.error("deletable_listings failed", error.code, error.message); return new Set(); }
  return new Set((data ?? []) as string[]);
}

/** Deletes a listing with no history, then removes its photo files. */
export async function deleteListing(productId: string): Promise<{ ok: true } | { ok: false; reason: "has_history" | "error" }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("delete_listing", { p_product_id: productId });
  if (error) {
    if (error.message.includes("listing_has_history")) return { ok: false, reason: "has_history" };
    console.error("delete_listing failed", error.code, error.message);
    return { ok: false, reason: "error" };
  }
  await removeListingPhotos((data ?? []) as string[]);
  return { ok: true };
}

export async function setListingStatus(productId: string, action: StatusAction): Promise<{ ok: true; status: ListingStatus } | { ok: false; message: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("set_listing_status", { p_product_id: productId, p_action: action });
  if (error) {
    const known = knownError(error.message);
    if (known) return { ok: false, message: known.message };
    console.error("set_listing_status failed", error.code, error.message);
    return { ok: false, message: "Something went wrong. Please try again." };
  }
  return { ok: true, status: data as ListingStatus };
}

/** Uploads one already-checked photo into the store's folder. Storage RLS checks membership. */
export async function uploadListingPhoto(organizationId: string, bytes: Uint8Array, type: PhotoType): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const supabase = await createSupabaseServerClient();
  const path = newPhotoPath(organizationId, type);
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: PHOTO_MIME[type],
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    console.error("photo upload failed", error.message);
    return { ok: false, message: "That photo didn't upload. Please try again." };
  }
  return { ok: true, path };
}

/** Removes photos a vendor took off a listing. Best effort: a leftover file is harmless. */
export async function removeListingPhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.warn("could not remove old photos", error.message);
}
