/**
 * Bringing listings over from Facebook Marketplace without re-typing them.
 *
 * Facebook has no API for a person's own Marketplace listings, and reading their account for them
 * would break Facebook's terms and need their password. So people bring the listings themselves:
 * - Facebook's own "Download your information" file (ZIP or JSON, Marketplace selected), read in
 *   the browser; photos inside the ZIP come along.
 * - Or the text of a listing, copied and pasted.
 * Everything found becomes a DRAFT the person checks before publishing. Contact details and
 * off-platform payment are taken out (contact stays in the app), and the person is told.
 *
 * Pure functions: used in the browser and in tests.
 */
import { contactViolations } from "@/modules/messages/safety";

export interface ImportedListing {
  /** Where it came from: a file path inside the download, or "pasted". */
  source: string;
  title: string;
  description: string;
  /** Cents; 0 = free; null = no price found. */
  priceCents: number | null;
  /** Paths of photos inside the ZIP (Facebook's "uri"). */
  photos: string[];
  category: string;
  /** Probably something the person listed (not bought or saved). */
  likelyOwn: boolean;
  /** Lines taken out because they held contact details or payment outside the app. */
  removed: number;
}

/** Facebook's download writes UTF-8 bytes as if each byte were a character ("cafÃ©"). */
export function fixFacebookText(s: string): string {
  if (!/[Â-ô][\u0080-¿]/.test(s)) return s;
  if ([...s].some((c) => c.charCodeAt(0) > 0xff)) return s;
  try {
    const bytes = Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

/** "$1,250", "CA$40", "40 $", 40, { amount: "40.00" }, "Free" → cents. */
export function priceToCents(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return priceToCents(o.amount ?? o.price ?? o.value ?? o.formatted_amount ?? null);
  }
  const s = String(v).trim().toLowerCase();
  if (/^(free|gratuit|gratuite|0)$/.test(s)) return 0;
  const m = s.replace(/\s/g, "").match(/(\d{1,3}(?:[,.]\d{3})+|\d+)(?:[.,](\d{1,2}))?/);
  if (!m) return null;
  const whole = Number(m[1].replace(/[,.]/g, ""));
  const frac = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  const cents = whole * 100 + frac;
  return cents <= 10_000_000 ? cents : null;
}

/**
 * Drops sentences/lines with contact details or off-platform payment; counts what went.
 * Uses the strict (conversation) rule: on Facebook people write "message me on WhatsApp", which
 * a listing here must not carry. The person sees how much was taken out and can edit the draft.
 */
export function stripContact(text: string): { text: string; removed: number } {
  let removed = 0;
  const kept: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (contactViolations(line, true).length === 0) { kept.push(line); continue; }
    // Keep the parts of the line that are fine.
    const parts = line.split(/(?<=[.!?])\s+/).filter((p) => {
      const bad = contactViolations(p, true).length > 0;
      if (bad) removed += 1;
      return !bad;
    });
    if (parts.length) kept.push(parts.join(" "));
  }
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

const CATEGORY_WORDS: [string, RegExp][] = [
  ["tools-diy", /\b(drill|saw|ladder|tool|sander|wrench|compressor|nailer|grinder|dewalt|milwaukee|makita|ryobi|perceuse|scie|échelle|outil)/i],
  ["camping-outdoor", /\b(camping|coleman|sleeping bag|kayak|canoe|cooler|backpack|hiking|fishing|tente|sac de couchage)/i],
  ["sports-fitness", /\b(bike|bicycle|treadmill|weights?|dumbbell|golf|hockey|skates?|skis?|snowboard|fitness|vélo|patins)/i],
  ["party-event", /\b(party|wedding|tent|canopy|tables? and chairs|banquet|decoration|backdrop|fête|mariage|chapiteau)/i],
  ["photo-video", /\b(camera|lens|tripod|gopro|canon|nikon|sony a\d|drone|gimbal|appareil photo|objectif)/i],
  ["home-garden", /\b(lawn ?mower|trimmer|snow ?blower|garden|hose|pressure washer|leaf blower|tondeuse|jardin|souffleuse)/i],
  ["electronics", /\b(laptop|computer|monitor|tablet|ipad|iphone|phone|tv|television|projector|xbox|playstation|ps5|nintendo|console|ordinateur|écran|tablette)/i],
  ["cleaning", /\b(vacuum|carpet cleaner|steam cleaner|shampooer|aspirateur|nettoyeur)/i],
  ["baby-kids", /\b(stroller|crib|car seat|high ?chair|baby|toddler|kids?|toy|poussette|bébé|enfant|jouet)/i],
  ["furniture", /\b(sofa|couch|chair|table|desk|dresser|bed|mattress|bookshelf|cabinet|wardrobe|canapé|chaise|bureau|lit|commode|meuble)/i],
  ["audio-dj-lighting", /\b(speaker|amp|mixer|microphone|dj|subwoofer|haut-parleur|micro)/i],
  ["appliances", /\b(fridge|refrigerator|freezer|washer|dryer|stove|oven|microwave|dishwasher|air condition|dehumidifier|réfrigérateur|congélateur|laveuse|sécheuse|four)/i],
  ["fashion-accessories", /\b(dress|jacket|coat|shoes|boots|handbag|purse|suit|jewel|watch|robe|manteau|souliers|bottes|sac à main)/i],
  ["office-business", /\b(printer|shredder|office|filing|imprimante)/i],
  ["musical-instruments", /\b(guitar|piano|keyboard|drum|violin|ukulele|guitare|batterie|violon)/i],
  ["kitchen-catering", /\b(chafing|catering|commercial mixer|warmer|kitchenaid|traiteur)/i],
  ["moving-handling", /\b(dolly|hand truck|moving blanket|trailer|diable|remorque)/i],
  ["arts-crafts", /\b(sewing machine|easel|cricut|craft|paint|couture|chevalet|bricolage)/i],
  ["education-training", /\b(textbook|book|whiteboard|learning|manuel|livre)/i],
  ["packaging-shipping", /\b(boxes|pallet|crate|bubble wrap|boîtes|palette)/i],
];

/** Best guess from the words; the person can change it before importing. */
export function guessCategory(text: string, fallback = "home-garden", title?: string): string {
  for (const t of title ? [title, text] : [text]) for (const [slug, re] of CATEGORY_WORDS) if (re.test(t)) return slug;
  return fallback;
}

const TITLE_KEYS = ["title", "listing_title", "item_title", "name"];
const DESC_KEYS = ["description", "listing_description", "item_description", "body", "text"];
const PRICE_KEYS = ["price", "listing_price", "item_price", "amount"];
// Facebook names files after the activity; purchases and saved items aren't the person's to list.
const OWN = /(sell|sold|listing|your_items|items_for_sale|vendus|vente)/i;
const NOT_OWN = /(bought|purchase|saved|offer|search|buyer|achet|enregistr)/i;

function str(o: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return fixFacebookText(v.trim());
  }
  return null;
}

function photoUris(v: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6 || v == null) return out;
  if (Array.isArray(v)) { for (const x of v) photoUris(x, out, depth + 1); return out; }
  if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k === "uri" && typeof x === "string" && /\.(jpe?g|png|webp|heic)$/i.test(x)) out.push(x);
      else photoUris(x, out, depth + 1);
    }
  }
  return out;
}

function looksLikeListing(o: Record<string, unknown>): boolean {
  const title = str(o, TITLE_KEYS);
  if (!title || title.length < 2 || title.length > 200) return false;
  const hasPrice = PRICE_KEYS.some((k) => k in o);
  const hasDesc = DESC_KEYS.some((k) => typeof o[k] === "string");
  return hasPrice || (hasDesc && photoUris(o).length > 0);
}

function toImported(o: Record<string, unknown>, source: string): ImportedListing {
  const rawTitle = str(o, TITLE_KEYS) ?? "";
  const rawDesc = str(o, DESC_KEYS) ?? "";
  const t = stripContact(rawTitle);
  const d = stripContact(rawDesc);
  const priceCents = priceToCents(PRICE_KEYS.map((k) => o[k]).find((v) => v != null));
  const title = (t.text || "Item from Facebook").slice(0, 120);
  return {
    source, title, description: d.text.slice(0, 4000), priceCents,
    photos: [...new Set(photoUris(o))].slice(0, 10),
    category: guessCategory(d.text, undefined, title),
    likelyOwn: OWN.test(source) || !NOT_OWN.test(source),
    removed: t.removed + d.removed,
  };
}

/** Every listing-shaped record in one JSON file of the download. */
export function listingsFromJson(json: unknown, source: string): ImportedListing[] {
  const found: ImportedListing[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || v == null || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    const o = v as Record<string, unknown>;
    if (looksLikeListing(o)) { found.push(toImported(o, source)); return; }
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  walk(json, 0);
  return found;
}

/** Same item listed twice (relisted, or in two files): keep the one with more detail. */
export function dedupe(items: ImportedListing[]): ImportedListing[] {
  const byKey = new Map<string, ImportedListing>();
  for (const it of items) {
    const key = `${it.title.toLowerCase()}|${it.priceCents ?? ""}`;
    const prev = byKey.get(key);
    if (!prev || it.description.length + it.photos.length * 50 > prev.description.length + prev.photos.length * 50) byKey.set(key, { ...it, likelyOwn: it.likelyOwn || Boolean(prev?.likelyOwn) });
  }
  return [...byKey.values()];
}

/** Noise copied along with a listing's text on Facebook. */
const PASTE_NOISE = /^(listed .*ago.*|publié .*|send seller a message|envoyer un message.*|is this still available\??|est-ce toujours disponible\??|message|send|envoyer|save|share|enregistrer|partager|see details|voir les détails|seller details|détails du vendeur|seller information|today's picks|sponsored|location is approximate|.*\bjoined facebook in\b.*|details|détails)$/i;

/** One listing pasted from Facebook: first line is the title, a price line, the rest describes it. */
export function parsePastedListing(text: string): ImportedListing | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !PASTE_NOISE.test(l));
  if (!lines.length) return null;
  const title = lines[0];
  let priceCents: number | null = null;
  let condition: string | null = null;
  const rest: string[] = [];
  for (const line of lines.slice(1)) {
    if (priceCents == null && /^(ca)?\$\s?\d|^\d[\d,. ]*\s?\$$|^(free|gratuit)$/i.test(line)) { priceCents = priceToCents(line); continue; }
    const c = line.match(/^(condition|état)\s*:?\s*(.+)$/i);
    if (c) { condition = c[2]; continue; }
    rest.push(line);
  }
  const t = stripContact(title);
  const d = stripContact([condition ? `Condition: ${condition}` : "", ...rest].filter(Boolean).join("\n"));
  const finalTitle = (t.text || "Item from Facebook").slice(0, 120);
  return {
    source: "pasted", title: finalTitle, description: d.text.slice(0, 4000), priceCents, photos: [],
    category: guessCategory(d.text, undefined, finalTitle), likelyOwn: true, removed: t.removed + d.removed,
  };
}

/** Facebook's condition words → ours. */
export function conditionFrom(text: string): "new" | "like_new" | "good" | "fair" {
  if (/used\s*[-–]\s*like new|like new|comme neuf/i.test(text)) return "like_new";
  if (/\bnew\b|\bneuf\b|\bneuve\b/i.test(text) && !/used|usagé/i.test(text)) return "new";
  if (/used\s*[-–]\s*fair|\bfair\b|passable/i.test(text)) return "fair";
  return "good";
}
