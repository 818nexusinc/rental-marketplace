"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { publicStorageUrl } from "@/lib/supabase/public";
import { MAX_PHOTO_BYTES, sniffPhotoType } from "@/modules/listings/photos";
import { listingSchema } from "@/modules/listings/schema";
import { deleteListing, getMyListing, listMyListings, removeListingPhotos, saveListing, setListingStatus, uploadListingPhoto, type StatusAction } from "@/modules/listings/service";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { tiersFromForm } from "@/modules/pricing/store-pricing";
import { refuseContact } from "@/modules/messages/guard";
import { draftListing, type DraftResult } from "@/modules/listings/assistant";
import { frFieldErrors, frMessage } from "@/lib/i18n";

async function managedStore(userId: string, organizationId: string) {
  const stores = await listMyOrganizations(userId);
  const store = stores.find((s) => s.id === organizationId);
  return store && canManageListings(store.role) ? store : null;
}

/** Public pages for this listing and its store show the change straight away. */
function refreshPublicPages(shareCode: string, handle: string | null) {
  updateTag(`listing:${shareCode}`);
  updateTag("listings");
  if (handle) updateTag(`storefront:${handle}`);
}

export type PhotoUploadResult = { ok: true; path: string; url: string } | { ok: false; error: string };

/** One photo per call, already resized in the browser, so each request stays small. */
export async function uploadPhoto(form: FormData): Promise<PhotoUploadResult> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const file = form.get("photo");
  const m = (msg: string) => frMessage(msg, user.locale);
  if (!(file instanceof Blob) || file.size === 0) return { ok: false, error: m("Choose a photo.") };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: m("That photo is too large. Try a smaller one.") };
  if (!(await managedStore(user.id, organizationId))) return { ok: false, error: m("Only the store's owner or a manager can add photos.") };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffPhotoType(bytes);
  if (!type) return { ok: false, error: m("Use a JPEG, PNG or WebP photo.") };
  const result = await uploadListingPhoto(organizationId, bytes, type);
  if (!result.ok) return { ok: false, error: m(result.message) };
  return { ok: true, path: result.path, url: publicStorageUrl(result.path) };
}

export type ListingFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  photos?: string[];
};

export async function saveListingAction(_prev: ListingFormState, form: FormData): Promise<ListingFormState> {
  const user = await requireUser("/sell/listings");
  const photoPaths = form.getAll("photoPaths").map(String).filter(Boolean);
  const raw = Object.fromEntries([...form].filter(([k]) => k !== "photoPaths" && !k.startsWith("$"))) as Record<string, string>;
  const back = { values: raw, photos: photoPaths };

  const parsed = listingSchema.safeParse({
    ...raw,
    productId: raw.productId || undefined,
    photoPaths,
    rents: raw.rents === "on",
    sells: raw.sells === "on",
    gives: raw.gives === "on",
    minDays: raw.minDays || undefined,
  });
  if (!parsed.success) return { fieldErrors: frFieldErrors(z.flattenError(parsed.error).fieldErrors, user.locale), ...back };

  const store = await managedStore(user.id, parsed.data.organizationId);
  if (!store) return { error: frMessage("Only the store's owner or a manager can edit listings.", user.locale), ...back };

  const before = parsed.data.productId ? await getMyListing(store.id, parsed.data.productId) : null;
  const result = await saveListing(parsed.data);
  if (!result.ok) {
    const message = frMessage(result.message, user.locale);
    return result.field ? { fieldErrors: { [result.field]: [message] }, ...back } : { error: message, ...back };
  }

  if (before) await removeListingPhotos(before.photo_paths.filter((p) => !parsed.data.photoPaths.includes(p)));
  refreshPublicPages(result.shareCode, store.handle);
  redirect(`/sell/listings/${result.productId}?store=${store.id}&saved=${result.status}`);
}

export async function listingStatusAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const action = String(form.get("action") ?? "") as StatusAction;
  if (!["pause", "resume", "archive", "restore"].includes(action)) return;
  const store = await managedStore(user.id, organizationId);
  if (!store) return;
  const listing = await getMyListing(store.id, productId);
  if (!listing) return;
  const result = await setListingStatus(productId, action);
  const outcome = result.ok ? result.status : "error";
  refreshPublicPages(listing.share_code, store.handle);
  redirect(action === "archive" || !result.ok
    ? `/sell/listings?store=${store.id}&updated=${outcome}`
    : `/sell/listings/${productId}?store=${store.id}&saved=${action === "restore" ? "restored" : outcome}`);
}

/** Deletes a listing that was never rented, bought or given away (the database checks). */
export async function deleteListingAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const back = form.get("view") === "archived" ? "&view=archived" : "";
  const store = await managedStore(user.id, organizationId);
  if (!store) return;
  const listing = await getMyListing(store.id, productId);
  if (!listing) redirect(`/sell/listings?store=${store.id}${back}`);
  const result = await deleteListing(productId);
  if (result.ok) refreshPublicPages(listing.share_code, store.handle);
  redirect(result.ok
    ? `/sell/listings?store=${store.id}${back}&updated=deleted`
    : `/sell/listings/${productId}?store=${store.id}&saved=${result.reason === "has_history" ? "has_history" : "error"}`);
}

/** AI draft from the photos already uploaded and the vendor's notes. Nothing is saved. */
export async function draftListingAction(organizationId: string, photoPaths: string[], notes: string): Promise<DraftResult> {
  const user = await requireUser("/sell/listings");
  if (!(await managedStore(user.id, organizationId))) return { ok: false, error: frMessage("Only the store's owner or a manager can use the assistant.", user.locale) };
  const r = await draftListing({ userId: user.id, organizationId, photoPaths: photoPaths.slice(0, 10).map(String), notes: String(notes ?? ""), locale: user.locale });
  return r.ok ? r : { ok: false, error: frMessage(r.error, user.locale) };
}


/** Marks a listing the store sells as ex-rental (shown to buyers with how often it was rented). */
export async function setExRentalAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const productId = String(form.get("productId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(productId)) return;
  const { error } = await (await createSupabaseServerClient()).rpc("set_ex_rental", { p_product: productId, p_value: form.get("value") === "1" });
  if (error) console.error("ex-rental flag failed", error.message);
  const code = String(form.get("code") ?? "");
  if (/^[A-Za-z0-9]{8}$/.test(code)) updateTag(`listing:${code}`);
  revalidatePath(`/sell/listings/${productId}`);
  void user;
}

/** Monthly price, longer-rental discounts, cleaning days and late fee (migration 0064). */
export async function rentalExtrasAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const store = await managedStore(user.id, organizationId);
  const back = (n: string) => redirect(`/sell/listings/${productId}?store=${organizationId}&saved=${n}`);
  if (!store || !/^[0-9a-f-]{36}$/.test(productId)) back("not_allowed");
  const cents = (k: string) => { const v = String(form.get(k) ?? "").replace(/[$\s,]/g, ""); if (!v) return null; const n = Math.round(Number(v) * 100); return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : NaN; };
  const monthly = cents("monthlyRate");
  const late = cents("lateFee");
  const buffer = Math.trunc(Number(form.get("bufferDays") ?? 0));
  if (Number.isNaN(monthly) || Number.isNaN(late) || !(buffer >= 0 && buffer <= 14)) back("extras_invalid");
  const { error } = await (await createSupabaseServerClient()).rpc("set_listing_rental_extras", {
    p_product: productId, p_monthly_cents: monthly, p_duration_discounts: tiersFromForm(form, "dur", "min_days"),
    p_buffer_days: buffer, p_late_fee_cents: late ?? 0,
  });
  if (error) { console.error("rental extras", error.message); back(error.code === "42501" ? "not_allowed" : "extras_invalid"); }
  const listing = await getMyListing(organizationId, productId);
  if (listing) refreshPublicPages(listing.share_code, store!.handle);
  back("extras_saved");
}

/** Replaces a rental listing's add-ons (accessories, services, consumables), up to 6. */
export async function addonsAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const store = await managedStore(user.id, organizationId);
  const back = (n: string) => redirect(`/sell/listings/${productId}?store=${organizationId}&saved=${n}`);
  if (!store || !/^[0-9a-f-]{36}$/.test(productId)) back("not_allowed");
  const addons: { name: string; price_cents: number; per_day: boolean; max_quantity: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const name = String(form.get(`addonName${i}`) ?? "").trim().slice(0, 60);
    const price = String(form.get(`addonPrice${i}`) ?? "").replace(/[$\s,]/g, "");
    if (!name && !price) continue;
    const cents = Math.round(Number(price) * 100);
    const max = Math.trunc(Number(form.get(`addonMax${i}`) ?? 1));
    if (name.length < 2 || !Number.isFinite(cents) || cents < 0 || cents > 1_000_000 || !(max >= 1 && max <= 10)) back("addons_invalid");
    addons.push({ name, price_cents: cents, per_day: form.get(`addonPerDay${i}`) === "on", max_quantity: max });
  }
  if (await refuseContact(addons.map((a) => a.name), false, "listing")) back("contact_blocked");
  const { error } = await (await createSupabaseServerClient()).rpc("save_listing_addons", { p_product: productId, p_addons: addons });
  if (error) { console.error("addons", error.message); back(error.code === "42501" ? "not_allowed" : "addons_invalid"); }
  const listing = await getMyListing(organizationId, productId);
  if (listing) refreshPublicPages(listing.share_code, store!.handle);
  back("addons_saved");
}

/** SKU, barcode and low-stock alert level (migration 0067). */
export async function codesAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const back = (n: string) => redirect(`/sell/listings/${productId}?store=${organizationId}&saved=${n}`);
  if (!(await managedStore(user.id, organizationId)) || !/^[0-9a-f-]{36}$/.test(productId)) back("not_allowed");
  const sku = String(form.get("sku") ?? "").trim();
  const barcode = String(form.get("barcode") ?? "").replace(/\s/g, "");
  const lowRaw = String(form.get("lowStock") ?? "").trim();
  const low = lowRaw === "" ? null : Math.trunc(Number(lowRaw));
  if ((sku && !/^[A-Za-z0-9._/-]{1,40}$/.test(sku)) || (barcode && !/^[A-Za-z0-9-]{4,48}$/.test(barcode)) || (low != null && !(low >= 0 && low <= 1000))) back("codes_invalid");
  const { error } = await (await createSupabaseServerClient()).rpc("set_listing_codes", { p_product: productId, p_sku: sku, p_barcode: barcode, p_low_stock: low });
  if (error) back(error.code === "23505" ? "sku_taken" : error.code === "42501" ? "not_allowed" : "codes_invalid");
  back("codes_saved");
}

/** Filter values for the listing's category (only known options are kept, by the database). */
export async function attributesAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const store = await managedStore(user.id, organizationId);
  const back = (n: string) => redirect(`/sell/listings/${productId}?store=${organizationId}&saved=${n}`);
  if (!store || !/^[0-9a-f-]{36}$/.test(productId)) back("not_allowed");
  const values: Record<string, string> = {};
  for (const [k, v] of form) { const m = /^attr_([a-z][a-z0-9_]{1,30})$/.exec(k); if (m && String(v)) values[m[1]] = String(v).slice(0, 60); }
  const { error } = await (await createSupabaseServerClient()).rpc("set_listing_attributes", { p_product: productId, p_values: values });
  if (error) back("error");
  const listing = await getMyListing(organizationId, productId);
  if (listing) refreshPublicPages(listing.share_code, store!.handle);
  back("attributes_saved");
}

const MAX_ATTACHMENT_BYTES = 2_500_000;
/** Manuals, size charts, guides: PDF or image, up to 5 per listing. */
export async function attachmentAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const productId = String(form.get("productId") ?? "");
  const store = await managedStore(user.id, organizationId);
  const back = (n: string) => redirect(`/sell/listings/${productId}?store=${organizationId}&saved=${n}`);
  if (!store || !/^[0-9a-f-]{36}$/.test(productId)) back("not_allowed");
  const db = await createSupabaseServerClient();
  const removeId = String(form.get("remove") ?? "");
  if (/^[0-9a-f-]{36}$/.test(removeId)) {
    const { data: path } = await db.rpc("remove_listing_attachment", { p_id: removeId });
    if (typeof path === "string" && path) await db.storage.from("listing-files").remove([path]);
  } else {
    const file = form.get("file");
    const title = String(form.get("title") ?? "").trim().slice(0, 80);
    if (!(file instanceof File) || file.size === 0 || file.size > MAX_ATTACHMENT_BYTES || title.length < 2) back("file_invalid");
    const bytes = new Uint8Array(await (file as File).arrayBuffer());
    const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    const type = pdf ? "pdf" : sniffPhotoType(bytes);
    if (!type) back("file_invalid");
    if (await refuseContact([title], false, "listing")) back("contact_blocked");
    const path = `${organizationId}/${productId}/${crypto.randomUUID()}.${type}`;
    const mime = type === "pdf" ? "application/pdf" : type === "jpg" ? "image/jpeg" : `image/${type}`;
    const { error: upErr } = await db.storage.from("listing-files").upload(path, bytes, { contentType: mime, upsert: false });
    if (upErr) back("file_invalid");
    const { error } = await db.rpc("add_listing_attachment", { p_product: productId, p_title: title, p_path: path, p_bytes: bytes.byteLength });
    if (error) { await db.storage.from("listing-files").remove([path]); back(error.message.includes("too_many_files") ? "too_many_files" : "file_invalid"); }
  }
  const listing = await getMyListing(organizationId, productId);
  if (listing) refreshPublicPages(listing.share_code, store!.handle);
  back("files_saved");
}

/** Publishes every draft in the store (each still passes its checks). Reports how it went. */
export async function publishAllDraftsAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/listings");
  const organizationId = String(form.get("organizationId") ?? "");
  const store = await managedStore(user.id, organizationId);
  if (!store) return;
  const drafts = (await listMyListings(store.id)).filter((l) => l.status === "draft").slice(0, 60);
  let live = 0, review = 0, failed = 0;
  for (const d of drafts) {
    const r = await setListingStatus(d.id, "resume");
    if (r.ok && r.status === "published") live++;
    else if (r.ok && r.status === "pending_review") review++;
    else failed++;
    if (r.ok) refreshPublicPages(d.share_code, store.handle);
  }
  redirect(`/sell/listings?store=${store.id}&updated=bulk&live=${live}&review=${review}&failed=${failed}`);
}
