/** Largest photo accepted after the browser has resized it (the bucket allows 3 MB). */
export const MAX_PHOTO_BYTES = 2_500_000;

export type PhotoType = "webp" | "jpg" | "png";

export const PHOTO_MIME: Record<PhotoType, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

/** Identifies an image by its first bytes, so a renamed file can't pass as a photo. */
export function sniffPhotoType(b: Uint8Array): PhotoType | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  return null;
}

/** Storage path for a new listing photo: "<store id>/<random id>.<ext>" (storage RLS checks the folder). */
export function newPhotoPath(organizationId: string, type: PhotoType, id: string = crypto.randomUUID()): string {
  return `${organizationId}/${id}.${type}`;
}
