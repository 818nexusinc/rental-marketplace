/**
 * Turning a screenshot of a Facebook Marketplace listing into a draft, on the person's own device.
 *
 * The browser reads the screenshot's text (tesseract.js, loaded from /ocr on our own site) and
 * hands the words here. These pure functions:
 * - find the item's photo: the largest area of the screenshot with no text in it, with plain
 *   borders (Facebook's dark frame on desktop) trimmed away;
 * - pick out the title (the biggest text), price, condition and description, dropping Facebook's
 *   own buttons and labels, and anything with contact details (the same rules as pasted text).
 * Nothing is sent anywhere until the person checks the draft and imports it.
 */
import { conditionFrom, guessCategory, priceToCents, stripContact, type ImportedListing } from "./facebook-import";

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface OcrWord extends Box { text: string; conf: number; line: number }
/** Raw pixels (RGB or RGBA), usually a scaled-down copy of the screenshot. */
export interface Pixels { data: Uint8Array | Uint8ClampedArray; width: number; height: number; channels: 3 | 4 }

/** Words read with less confidence than this are treated as texture inside a photo, not text. */
export const TEXT_CONFIDENCE = 60;
/** A line counts as text only if its typical word is read this confidently (photos read as junk). */
const LINE_CONFIDENCE = 70;

/**
 * The words that are really text: confidently read, with some letters or digits, on a line that
 * is itself confidently read. Texture in a photo often yields a few "confident" junk words, but
 * never a confident line.
 */
export function textWords(words: OcrWord[]): OcrWord[] {
  const lineConf = new Map<number, number[]>();
  for (const w of words) lineConf.set(w.line, [...(lineConf.get(w.line) ?? []), w.conf]);
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return words.filter((w) =>
    w.conf >= TEXT_CONFIDENCE
    && /[\p{L}\p{N}$]/u.test(w.text)
    && median(lineConf.get(w.line)!) >= LINE_CONFIDENCE);
}

const inside = (b: Box, r: Box) => {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1;
};

/** Largest rectangle of free cells in a grid (classic histogram method). */
function largestFree(free: boolean[][]): { r0: number; c0: number; r1: number; c1: number; area: number } | null {
  const rows = free.length, cols = free[0]?.length ?? 0;
  const h = new Array<number>(cols).fill(0);
  let best: { r0: number; c0: number; r1: number; c1: number; area: number } | null = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) h[c] = free[r][c] ? h[c] + 1 : 0;
    const stack: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const cur = c === cols ? 0 : h[c];
      while (stack.length && h[stack[stack.length - 1]] >= cur) {
        const top = stack.pop()!;
        const height = h[top];
        const left = stack.length ? stack[stack.length - 1] + 1 : 0;
        const area = height * (c - left);
        if (height && (!best || area > best.area)) best = { r0: r - height + 1, c0: left, r1: r, c1: c - 1, area };
      }
      stack.push(c);
    }
  }
  return best;
}

const lum = (px: Pixels, x: number, y: number) => {
  const i = (y * px.width + x) * px.channels;
  return 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
};

/** Is this row (or column) of the box one plain colour? Used to trim borders and blank areas. */
function plainLine(px: Pixels, fixed: number, from: number, to: number, horizontal: boolean): { plain: boolean; mean: number } {
  let sum = 0, sq = 0, n = 0;
  const step = Math.max(1, Math.floor((to - from) / 80));
  for (let v = from; v <= to; v += step) {
    const l = horizontal ? lum(px, v, fixed) : lum(px, fixed, v);
    sum += l; sq += l * l; n++;
  }
  const mean = sum / n;
  return { plain: Math.sqrt(Math.max(0, sq / n - mean * mean)) < 5, mean };
}

/** Shrinks a box while its outer rows/columns are one plain colour (a frame or empty space). */
function trimPlain(px: Pixels, b: Box): Box {
  let { x0, y0, x1, y1 } = b;
  const minSide = 8;
  let changed = true;
  while (changed && x1 - x0 > minSide && y1 - y0 > minSide) {
    changed = false;
    if (plainLine(px, y0, x0, x1, true).plain) { y0++; changed = true; }
    if (plainLine(px, y1, x0, x1, true).plain) { y1--; changed = true; }
    if (plainLine(px, x0, y0, y1, false).plain) { x0++; changed = true; }
    if (plainLine(px, x1, y0, y1, false).plain) { x1--; changed = true; }
  }
  return { x0, y0, x1, y1 };
}

/**
 * Where the item's photo is in the screenshot, in the same coordinates as `px`.
 * `text` are the boxes of words read with confidence (already scaled to `px`).
 * Returns null when no photo-sized area is found.
 */
export function findPhoto(px: Pixels, text: Box[]): Box | null {
  const cell = Math.max(2, Math.round(Math.min(px.width, px.height) / 60));
  const cols = Math.ceil(px.width / cell), rows = Math.ceil(px.height / cell);
  const free = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(true));
  const pad = cell; // keep a little space around text
  for (const t of text) {
    for (let r = Math.max(0, Math.floor((t.y0 - pad) / cell)); r <= Math.min(rows - 1, Math.floor((t.y1 + pad) / cell)); r++)
      for (let c = Math.max(0, Math.floor((t.x0 - pad) / cell)); c <= Math.min(cols - 1, Math.floor((t.x1 + pad) / cell)); c++) free[r][c] = false;
  }
  const minArea = 0.08 * px.width * px.height;
  for (let attempt = 0; attempt < 4; attempt++) {
    const rect = largestFree(free);
    if (!rect) return null;
    const box: Box = {
      x0: rect.c0 * cell, y0: rect.r0 * cell,
      x1: Math.min(px.width - 1, (rect.c1 + 1) * cell - 1), y1: Math.min(px.height - 1, (rect.r1 + 1) * cell - 1),
    };
    if ((box.x1 - box.x0) * (box.y1 - box.y0) < minArea) return null;
    const trimmed = trimPlain(px, box);
    const area = (trimmed.x1 - trimmed.x0) * (trimmed.y1 - trimmed.y0);
    if (area >= minArea * 0.6) return trimmed;
    // Blank space, not a photo: rule it out and look again.
    for (let r = rect.r0; r <= rect.r1; r++) for (let c = rect.c0; c <= rect.c1; c++) free[r][c] = false;
  }
  return null;
}

/** Facebook's own labels and buttons that appear in a listing screenshot (EN and FR). */
const UI_WORDS = new Set(["message", "save", "share", "send", "envoyer", "enregistrer", "partager", "more", "plus", "…", "...", "·", "|"]);
const UI_LINE = /^(<|‹|«|←)?\s*(marketplace|facebook)$|^\d{1,2}[:h]\d{2}\b|^(send seller a message|envoyer un message au vendeur|envoyez un message au vendeur)$|^(hi|bonjour)[, ].*(available|disponible)\??$|^(details|détails|description|seller details|détails du vendeur|see more|voir plus|see translation|voir la traduction)$/i;
const STOP_LINE = /^(seller information|seller details|informations sur le vendeur|détails du vendeur|location is approximate|l'emplacement est approximatif|today's picks|sélections du jour|sponsored|commandité|related listings|annonces similaires)(?=\s|$|[.:])|joined facebook in|a rejoint facebook en/i;
const PRICE_LINE = /^(ca\s?)?\$\s?\d[\d,.\s]*$|^\d[\d\s.,]*\s?\$(\s?ca)?$|^(free|gratuit|gratuite)$/i;
const LISTED_LINE = /^(listed|publié|publiée|mis en vente)(?=\s|:|$)/i; // not \b: it fails after "é"
const CONDITION_LINE = /^(condition|état)\s*:?\s*(.+)$/i;

export interface ScreenshotListing extends ImportedListing {
  condition: "new" | "like_new" | "good" | "fair";
  /** "Moncton, NB" when the screenshot shows where it was listed. */
  location: string | null;
}

/** Builds a draft from the words read in a screenshot. `photo` (same coordinates as the words) is skipped. */
export function listingFromWords(words: OcrWord[], photo: Box | null, source = "screenshot"): ScreenshotListing | null {
  const kept = textWords(words).filter((w) => !(photo && inside(w, photo)));
  // Rebuild lines in reading order.
  const byLine = new Map<number, OcrWord[]>();
  for (const w of kept) byLine.set(w.line, [...(byLine.get(w.line) ?? []), w]);
  const lines = [...byLine.values()]
    .map((ws) => {
      ws.sort((a, b) => a.x0 - b.x0);
      const heights = ws.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
      return {
        text: ws.map((w) => w.text.trim()).join(" ").replace(/\s+/g, " ").trim(),
        y: Math.min(...ws.map((w) => w.y0)), x: Math.min(...ws.map((w) => w.x0)),
        size: heights[Math.floor(heights.length / 2)],
      };
    })
    .filter((l) => l.text && !UI_LINE.test(l.text) && !l.text.split(" ").every((w) => UI_WORDS.has(w.toLowerCase())))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  if (!lines.length) return null;

  // Stop at the seller section and everything after it.
  const stop = lines.findIndex((l) => STOP_LINE.test(l.text));
  const body = stop >= 0 ? lines.slice(0, stop) : lines;
  if (!body.length) return null;

  // Title: the biggest text (Facebook shows it larger than everything else), else the first line.
  const sizes = body.map((l) => l.size).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  const biggest = body.reduce((a, b) => (b.size > a.size ? b : a));
  const titleIdx = biggest.size >= median * 1.2 && !PRICE_LINE.test(biggest.text) ? body.indexOf(biggest) : 0;
  const title = body[titleIdx].text;

  let priceCents: number | null = null;
  let condition: string | null = null;
  let location: string | null = null;
  const desc: string[] = [];
  for (const l of body.slice(titleIdx + 1)) {
    if (priceCents == null && PRICE_LINE.test(l.text)) { priceCents = priceToCents(l.text); continue; }
    if (LISTED_LINE.test(l.text)) {
      const m = l.text.match(/(?:^|\s)(?:in|à)\s+(.+?)\s*$/i); // \b would miss "à"
      if (m) location = m[1].replace(/\s*\(?\bN\.-B\.\)?$/i, ", NB").trim();
      continue;
    }
    const c = l.text.match(CONDITION_LINE);
    if (c && !condition) { condition = c[2]; continue; }
    desc.push(l.text);
  }
  // A price shown before the title (rare layouts) still counts.
  if (priceCents == null) {
    const early = body.slice(0, titleIdx).find((l) => PRICE_LINE.test(l.text));
    if (early) priceCents = priceToCents(early.text);
  }

  const t = stripContact(title);
  const d = stripContact(desc.join(" ").replace(/\s+([.,;:!?])/g, "$1").trim());
  const finalTitle = (t.text || "Item from Facebook").slice(0, 120);
  return {
    source, title: finalTitle, description: d.text.slice(0, 4000), priceCents, photos: [],
    category: guessCategory(d.text, undefined, finalTitle), likelyOwn: true, removed: t.removed + d.removed,
    condition: conditionFrom(condition ?? d.text), location,
  };
}
