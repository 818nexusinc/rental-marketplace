import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_PHOTO_BYTES, PHOTO_MIME, sniffPhotoType } from "@/modules/listings/photos";
import { authorize } from "./handover";

const BUCKET = "inspection-photos";
export type InspectionStage = "customer_receipt" | "return";
export const MAX_INSPECTION_PHOTOS = 12;

/** Which side took a condition photo. */
export type PhotoParty = "store" | "renter";
export interface InspectionPhoto { url: string; sha256: string; capturedAt: string; takenBy: PhotoParty }
export type InspectionSet = Record<InspectionStage, InspectionPhoto[]>;

/**
 * Adds one condition photo (pick-up or return) for a booking, taken by the store's team or by
 * the renter. The store side is checked here; the database checks the renter is the order's
 * customer. The file goes to a private bucket and its SHA-256 is recorded with it.
 */
export async function addInspectionPhoto(userId: string, bookingId: string, stage: InspectionStage, bytes: Uint8Array, party: PhotoParty = "store"):
  Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: "That photo is too large. Try a smaller one." };
  const type = sniffPhotoType(bytes);
  if (!type) return { ok: false, error: "Use a JPEG, PNG or WebP photo." };
  if (party === "store" && !(await authorize(userId, bookingId))) return { ok: false, error: "Only the store's team can add condition photos." };

  const db = createSupabaseAdminClient();
  const path = `${bookingId}/${stage}/${party === "renter" ? "renter-" : ""}${randomUUID()}.${type}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: PHOTO_MIME[type], upsert: false });
  if (upErr) {
    console.error("inspection upload failed", upErr.message);
    return { ok: false, error: "That photo didn't upload. Please try again." };
  }
  const { error } = await db.rpc("add_inspection_photo", { p_booking_id: bookingId, p_stage: stage, p_actor: userId, p_storage_path: path, p_sha256: sha256, p_party: party });
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    const msg = error.message.includes("too_many_photos") ? `Up to ${MAX_INSPECTION_PHOTOS} photos per stage.`
      : error.message.includes("wrong_stage") ? "Photos for this step can't be added any more."
      : error.message.includes("not_the_renter") ? "Only the renter on this order can add these photos." : "That photo didn't save. Please try again.";
    return { ok: false, error: msg };
  }
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
  return { ok: true, url: data?.signedUrl ?? "" };
}

/** Condition photos for bookings, with links valid for an hour. Callers check who may see them. */
export async function listInspectionPhotos(bookingIds: string[]): Promise<Map<string, InspectionSet>> {
  const out = new Map<string, InspectionSet>();
  if (bookingIds.length === 0) return out;
  const db = createSupabaseAdminClient();
  const { data } = await db.from("inspections")
    .select("rental_booking_id, stage, inspection_photos(storage_path, sha256, captured_at, taken_by)")
    .in("rental_booking_id", bookingIds).in("stage", ["customer_receipt", "return"]);
  type R = { rental_booking_id: string; stage: InspectionStage; inspection_photos: { storage_path: string; sha256: string; captured_at: string; taken_by: PhotoParty }[] };
  const rows = (data ?? []) as unknown as R[];
  const paths = rows.flatMap((r) => r.inspection_photos.map((p) => p.storage_path));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await db.storage.from(BUCKET).createSignedUrls(paths, 3600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
  }
  for (const r of rows) {
    const set = out.get(r.rental_booking_id) ?? { customer_receipt: [], return: [] };
    set[r.stage] = r.inspection_photos
      .sort((a, b) => a.captured_at.localeCompare(b.captured_at))
      .map((p) => ({ url: signed.get(p.storage_path) ?? "", sha256: p.sha256, capturedAt: p.captured_at, takenBy: p.taken_by ?? "store" }));
    out.set(r.rental_booking_id, set);
  }
  return out;
}
