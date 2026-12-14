import "server-only";
import sharp from "sharp";
import { PHOTO_MIME, sniffPhotoType } from "@/modules/listings/photos";

/**
 * Site-editor logo uploads. PNG, JPEG and WebP are stored as they are. An SVG is checked for
 * anything active or external (scripts, event handlers, links to other files) and then converted
 * to a transparent PNG on the server, so no SVG is ever stored or served.
 */

export const LOGO_MAX_BYTES = 1_000_000;
/** Rendered height of a converted SVG: crisp at 40 px on 3× screens and in emails. */
const SVG_RENDER_HEIGHT = 240;

export type LogoResult =
  | { ok: true; bytes: Uint8Array; ext: "png" | "jpg" | "webp"; mime: string; converted: boolean }
  | { ok: false; reason: "logo_too_big" | "logo_type" | "logo_unsafe" | "logo_unreadable" };

const decoder = new TextDecoder("utf-8", { fatal: false });

/** Does this look like an SVG document (optionally after a BOM, XML declaration or comments)? */
export function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = decoder.decode(bytes.subarray(0, 2048)).replace(/^﻿/, "");
  return /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head);
}

const UNSAFE: RegExp[] = [
  /<!ENTITY/i, // entity expansion
  /<script/i,
  /<foreignObject/i,
  /<(iframe|embed|object|audio|video|animate|set|handler|listener)\b/i,
  /\son[a-z]+\s*=/i, // onload=, onclick=…
  /javascript\s*:/i,
  /data\s*:\s*(?!image\/(png|jpe?g|webp|gif);base64,)/i, // data: other than an embedded raster image
  /(?:xlink:)?href\s*=\s*["']?\s*(?!#|data:image\/(png|jpe?g|webp|gif);base64,)[^"'\s>]/i, // links to other files or sites
  /url\(\s*["']?\s*(?!#)[^"'\s)]/i, // CSS url() to anything but an in-file gradient/pattern
  /@import/i,
];

/** Returns the first unsafe construct found, or null when the SVG is a plain drawing. */
export function unsafeSvgReason(svg: string): string | null {
  for (const re of UNSAFE) if (re.test(svg)) return re.source;
  return null;
}

export async function prepareLogo(file: File): Promise<LogoResult> {
  if (file.size > LOGO_MAX_BYTES) return { ok: false, reason: "logo_too_big" };
  const bytes = new Uint8Array(await file.arrayBuffer());

  const raster = sniffPhotoType(bytes);
  if (raster) return { ok: true, bytes, ext: raster, mime: PHOTO_MIME[raster], converted: false };

  const text = decoder.decode(bytes);
  // Check for unsafe content before the shape test, so an SVG with an entity block is reported as unsafe.
  if (/<svg[\s>]/i.test(text.slice(0, 4096)) && unsafeSvgReason(text)) return { ok: false, reason: "logo_unsafe" };
  if (!looksLikeSvg(bytes)) return { ok: false, reason: "logo_type" };

  try {
    const png = await sharp(Buffer.from(text), { density: 600, limitInputPixels: 60_000_000 })
      .trim({ threshold: 1 }) // drop empty margins so the mark fills the header height
      .resize({ height: SVG_RENDER_HEIGHT, width: 1600, fit: "inside", withoutEnlargement: false })
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { ok: true, bytes: new Uint8Array(png), ext: "png", mime: "image/png", converted: true };
  } catch {
    return { ok: false, reason: "logo_unreadable" };
  }
}
