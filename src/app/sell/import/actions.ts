"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { frMessage } from "@/lib/i18n";
import { listingSchema } from "@/modules/listings/schema";
import sharp from "sharp";
import { rateLimit } from "@/lib/security/guard";
import { isFacebookPhotoUrl } from "@/modules/listings/facebook-collector";
import { sniffPhotoType } from "@/modules/listings/photos";
import { getMyListing, saveListing, setListingStatus, uploadListingPhoto } from "@/modules/listings/service";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

const item = z.object({
  title: z.string().max(200),
  description: z.string().max(4000),
  category: z.string().max(60),
  condition: z.enum(["new", "like_new", "good", "fair"]),
  /** sell: price is the sale price; rent: price is per day; give: free. */
  mode: z.enum(["sell", "rent", "give"]),
  priceCents: z.number().int().min(0).max(10_000_000).nullable(),
  photoPaths: z.array(z.string().max(200)).max(10),
});
export type ImportItem = z.infer<typeof item>;
export type ImportResult = { ok: true; productId: string } | { ok: false; error: string };

const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

/** Saves imported listings as drafts (never published here): the person checks each one first. */
export async function importListingsAction(organizationId: string, items: ImportItem[]): Promise<ImportResult[]> {
  const user = await requireUser("/sell/import");
  const m = (s: string) => frMessage(s, user.locale);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role)) return items.map(() => ({ ok: false, error: m("Only the store's owner or a manager can add listings.") }));
  const results: ImportResult[] = [];
  for (const raw of items.slice(0, 25)) {
    const parsed = item.safeParse(raw);
    if (!parsed.success) { results.push({ ok: false, error: m("That item couldn't be read.") }); continue; }
    const v = parsed.data;
    const priced = v.mode !== "give" && v.priceCents ? dollars(v.priceCents) : "";
    const input = listingSchema.safeParse({
      organizationId, category: v.category, title: v.title.trim().slice(0, 120), description: v.description,
      condition: v.condition, brand: "", model: "", photoPaths: v.photoPaths,
      rents: v.mode === "rent", dailyRate: v.mode === "rent" ? priced : "", weeklyRate: "", deposit: "", minDays: 1, bookingMode: "request",
      sells: v.mode === "sell", gives: v.mode === "give", salePrice: v.mode === "sell" ? priced : "",
      quantity: 1, intent: "draft",
    });
    if (!input.success) {
      const first = input.error.issues[0];
      results.push({ ok: false, error: m(first?.message ?? "That item couldn't be saved.") });
      continue;
    }
    const saved = await saveListing(input.data);
    results.push(saved.ok ? { ok: true, productId: saved.productId } : { ok: false, error: m(saved.message) });
  }
  updateTag("listings");
  revalidatePath("/sell/listings");
  return results;
}

const PHOTO_MAX_BYTES = 12_000_000;

/**
 * Copies one photo of the seller's Facebook listing into their store. Only Facebook's image
 * servers (https, *.fbcdn.net) are fetched, without following redirects, with a size and time
 * cap; the bytes must really be a photo, and are re-encoded (which also drops hidden metadata).
 */
export async function importFacebookPhotoAction(organizationId: string, url: string): Promise<{ ok: true; path: string } | { ok: false }> {
  const user = await requireUser("/sell/import");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role) || !isFacebookPhotoUrl(url)) return { ok: false };
  if (!(await rateLimit("fb_photo", user.id, 400, 3600))) return { ok: false };
  try {
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000), cache: "no-store", headers: { accept: "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5" } });
    if (!res.ok || !res.body) return { ok: false };
    if (Number(res.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES) return { ok: false };
    // Read with a hard cap, whatever the headers claim.
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > PHOTO_MAX_BYTES) { await reader.cancel(); return { ok: false }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
    if (!sniffPhotoType(bytes)) return { ok: false };
    const jpeg = await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    const up = await uploadListingPhoto(organizationId, new Uint8Array(jpeg), "jpg");
    return up.ok ? { ok: true, path: up.path } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export type PublishResult = { ok: true; status: "published" | "pending_review" } | { ok: false; error: string };

/**
 * Puts imported drafts live in one go. Each listing still passes every check (photos, price,
 * category review); ones that need our team's look go to review, ones missing something say what.
 */
export async function publishListingsAction(organizationId: string, productIds: string[]): Promise<PublishResult[]> {
  const user = await requireUser("/sell/import");
  const m = (s: string) => frMessage(s, user.locale);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role)) return productIds.map(() => ({ ok: false, error: m("Only the store's owner or a manager can add listings.") }));
  const results: PublishResult[] = [];
  for (const id of productIds.slice(0, 60)) {
    const listing = await getMyListing(store.id, id);
    if (!listing) { results.push({ ok: false, error: m("We couldn't find that listing.") }); continue; }
    if (listing.status === "published" || listing.status === "pending_review") { results.push({ ok: true, status: listing.status }); continue; }
    const r = await setListingStatus(id, "resume");
    results.push(r.ok && (r.status === "published" || r.status === "pending_review") ? { ok: true, status: r.status } : { ok: false, error: m(r.ok ? "That listing couldn't go live." : r.message) });
  }
  updateTag("listings");
  revalidatePath("/sell/listings");
  revalidatePath("/");
  return results;
}
