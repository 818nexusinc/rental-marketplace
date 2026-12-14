import "server-only";
import sharp from "sharp";
import { sniffPhotoType } from "@/modules/listings/photos";

/**
 * Site-editor logo uploads, always stored as a trimmed, transparent PNG about 240 px tall.
 * - PNG, JPEG and WebP: when all four corners share one solid colour and that colour surrounds the
 *   logo, it is made transparent (including enclosed gaps like the hole in an "o"), with soft edges,
 *   then empty margins are trimmed. Images that already have transparency are only trimmed.
 * - SVG: checked for anything active or external (scripts, event handlers, links to other files),
 *   then rendered to PNG on the server, so no SVG is ever stored or served.
 */

export const LOGO_MAX_BYTES = 1_000_000;
/** Rendered height of a converted SVG: crisp at 40 px on 3× screens and in emails. */
const RENDER_HEIGHT = 240;
const MAX_WIDTH = 1600;

export type LogoResult =
  | { ok: true; bytes: Uint8Array; ext: "png"; mime: "image/png"; converted: boolean; backgroundRemoved: boolean }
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

  if (sniffPhotoType(bytes)) {
    try {
      const { png, removed } = await cleanRaster(bytes);
      return { ok: true, bytes: png, ext: "png", mime: "image/png", converted: false, backgroundRemoved: removed };
    } catch {
      return { ok: false, reason: "logo_unreadable" };
    }
  }

  const text = decoder.decode(bytes);
  // Check for unsafe content before the shape test, so an SVG with an entity block is reported as unsafe.
  if (/<svg[\s>]/i.test(text.slice(0, 4096)) && unsafeSvgReason(text)) return { ok: false, reason: "logo_unsafe" };
  if (!looksLikeSvg(bytes)) return { ok: false, reason: "logo_type" };

  try {
    const png = await sharp(Buffer.from(text), { density: 600, limitInputPixels: 60_000_000 })
      .trim({ threshold: 1 }) // drop empty margins so the mark fills the header height
      .resize({ height: RENDER_HEIGHT, width: MAX_WIDTH, fit: "inside", withoutEnlargement: false })
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { ok: true, bytes: new Uint8Array(png), ext: "png", mime: "image/png", converted: true, backgroundRemoved: false };
  } catch {
    return { ok: false, reason: "logo_unreadable" };
  }
}

/** Colour distance (0–441) between two RGB pixels. */
const dist = (d: Uint8Array, i: number, r: number, g: number, b: number) => Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b);

/**
 * Removes a solid background that surrounds the logo, then trims and resizes. Only pixels connected
 * to the image edge and close to the corner colour are cleared, with a soft edge for anti-aliasing.
 */
export async function cleanRaster(input: Uint8Array): Promise<{ png: Uint8Array; removed: boolean }> {
  const { data, info } = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, px = new Uint8Array(data.buffer, data.byteOffset, data.length);
  const at = (x: number, y: number) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const opaque = corners.every((i) => px[i + 3] > 245);
  const [r, g, b] = [0, 1, 2].map((k) => Math.round(corners.reduce((s, i) => s + px[i + k], 0) / 4));
  const uniform = corners.every((i) => dist(px, i, r, g, b) < 14);

  let removed = false;
  if (opaque && uniform) {
    const HARD = 14, SOFT = 40; // ≤ HARD: fully clear; up to SOFT: partly clear (anti-aliased edge)
    const seen = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0, tail = 0;
    const push = (x: number, y: number) => {
      const p = y * w + x;
      if (seen[p]) return;
      seen[p] = 1;
      if (dist(px, p * 4, r, g, b) <= SOFT) queue[tail++] = p;
    };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (head < tail) {
      const p = queue[head++], x = p % w, y = (p - x) / w, i = p * 4;
      const d = dist(px, i, r, g, b);
      px[i + 3] = d <= HARD ? 0 : Math.min(px[i + 3], Math.round(((d - HARD) / (SOFT - HARD)) * 255));
      if (d <= HARD) { // keep spreading only through clear background
        if (x > 0) push(x - 1, y);
        if (x < w - 1) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y < h - 1) push(x, y + 1);
      }
    }
    removed = tail > (w * h) / 20; // at least 5% of the image was background
    if (removed) {
      // Enclosed gaps in the background colour (the holes in "o", "p", "a"…) are background too.
      for (let i = 0; i < px.length; i += 4) {
        const d = dist(px, i, r, g, b);
        if (d <= SOFT) px[i + 3] = Math.min(px[i + 3], d <= HARD ? 0 : Math.round(((d - HARD) / (SOFT - HARD)) * 255));
      }
    }
  }

  const png = await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 1 })
    .resize({ height: RENDER_HEIGHT, width: MAX_WIDTH, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png: new Uint8Array(png), removed };
}
