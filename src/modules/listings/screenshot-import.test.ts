import { describe, expect, it } from "vitest";
import phone from "./__fixtures__/fb-phone-sofa.words.json";
import desktop from "./__fixtures__/fb-desktop-bike.words.json";
import { findPhoto, listingFromWords, textWords, type Box, type OcrWord, type Pixels } from "./screenshot-import";

// Words as tesseract.js read them from two mock Facebook Marketplace screenshots
// (a 1170×2532 phone screenshot and a 1440×900 desktop one).
const phoneWords = phone as OcrWord[];
const desktopWords = desktop as OcrWord[];

/** A white page with one textured "photo" block, for testing photo detection. */
function page(w: number, h: number, photo: Box, frame?: { box: Box; grey: number }): Pixels {
  const data = new Uint8Array(w * h * 3).fill(255);
  const set = (x: number, y: number, v: number) => { const i = (y * w + x) * 3; data[i] = v; data[i + 1] = (v * 7) % 256; data[i + 2] = 255 - v; };
  if (frame) for (let y = frame.box.y0; y <= frame.box.y1; y++) for (let x = frame.box.x0; x <= frame.box.x1; x++) { const i = (y * w + x) * 3; data[i] = data[i + 1] = data[i + 2] = frame.grey; }
  for (let y = photo.y0; y <= photo.y1; y++) for (let x = photo.x0; x <= photo.x1; x++) set(x, y, (x * 37 + y * 91) % 256);
  return { data, width: w, height: h, channels: 3 };
}

describe("screenshot import: reading the listing", () => {
  it("reads a phone screenshot: title, price, condition, place, description; drops Facebook's buttons", () => {
    const photo = { x0: 0, y0: 266, x1: 1165, y1: 1431 };
    const l = listingFromWords(phoneWords, photo)!;
    expect(l.title).toBe("Three-seat sofa, light grey");
    expect(l.priceCents).toBe(35000);
    expect(l.condition).toBe("like_new");
    expect(l.location).toBe("Moncton, NB");
    expect(l.category).toBe("furniture");
    expect(l.description).toContain("smoke-free, pet-free home");
    expect(l.description).not.toMatch(/send seller|is this available|message save share|seller information/i);
  });

  it("takes out contact details, like pasted text", () => {
    const l = listingFromWords(phoneWords, { x0: 0, y0: 266, x1: 1165, y1: 1431 })!;
    expect(l.description).not.toMatch(/506|555|text me/i);
    expect(l.removed).toBeGreaterThan(0);
  });

  it("reads a desktop screenshot and ignores junk read from inside the photo", () => {
    const l = listingFromWords(desktopWords, { x0: 140, y0: 194, x1: 936, y1: 698 })!;
    expect(l.title).toBe("Road bike, 56 cm frame");
    expect(l.priceCents).toBe(30000);
    expect(l.condition).toBe("good");
    expect(l.location).toBe("Riverview, NB");
    expect(l.description).toBe("Aluminium frame, Shimano 105 groupset, new tires this spring. Great for commuting.");
  });

  it("treats confidently read lines as text and photo texture as not text", () => {
    const kept = textWords(phoneWords).map((w) => w.text).join(" ");
    expect(kept).toContain("Three-seat");
    expect(kept).not.toMatch(/Pme|Æ|TPR/);
  });

  it("returns nothing when no text was read", () => {
    expect(listingFromWords([], null)).toBeNull();
  });

  it("reads a free item and Canadian French labels", () => {
    const w = (text: string, line: number, y: number, h = 20): OcrWord[] =>
      text.split(" ").map((t, i) => ({ text: t, conf: 95, line, x0: 10 + i * 60, x1: 60 + i * 60, y0: y, y1: y + h }));
    const words = [...w("Poussette pliable", 0, 100, 34), ...w("Gratuit", 1, 150), ...w("Publié il y a 2 jours à Dieppe (N.-B.)", 2, 180),
      ...w("État Usagé - comme neuf", 3, 220), ...w("Légère et facile à plier.", 4, 260), ...w("Informations sur le vendeur", 5, 300)];
    const l = listingFromWords(words, null)!;
    expect(l.title).toBe("Poussette pliable");
    expect(l.priceCents).toBe(0);
    expect(l.condition).toBe("like_new");
    expect(l.location).toBe("Dieppe, NB");
    expect(l.description).toBe("Légère et facile à plier.");
  });
});

describe("screenshot import: finding the photo", () => {
  it("finds a photo at the top of a phone-shaped screenshot", () => {
    const photo = { x0: 0, y0: 40, x1: 199, y1: 219 };
    const text = [{ x0: 10, y0: 5, x1: 80, y1: 15 }, { x0: 10, y0: 240, x1: 180, y1: 260 }, { x0: 10, y0: 270, x1: 120, y1: 285 }, { x0: 10, y0: 300, x1: 190, y1: 400 }];
    const found = findPhoto(page(200, 420, photo), text)!;
    expect(Math.abs(found.y0 - photo.y0)).toBeLessThanOrEqual(8);
    expect(Math.abs(found.y1 - photo.y1)).toBeLessThanOrEqual(8);
    expect(found.x1 - found.x0).toBeGreaterThan(180);
  });

  it("trims a plain frame around the photo (Facebook on a computer)", () => {
    const frame = { x0: 0, y0: 20, x1: 300, y1: 249 };
    const photo = { x0: 60, y0: 60, x1: 240, y1: 200 };
    const text = [{ x0: 310, y0: 30, x1: 390, y1: 50 }, { x0: 310, y0: 60, x1: 360, y1: 75 }, { x0: 310, y0: 90, x1: 395, y1: 200 }, { x0: 5, y0: 2, x1: 60, y1: 15 }];
    const found = findPhoto(page(400, 250, photo, { box: frame, grey: 24 }), text)!;
    for (const k of ["x0", "y0", "x1", "y1"] as const) expect(Math.abs(found[k] - photo[k])).toBeLessThanOrEqual(6);
  });

  it("finds no photo on a screenshot that is only text and white space", () => {
    const blank: Pixels = { data: new Uint8Array(200 * 300 * 3).fill(255), width: 200, height: 300, channels: 3 };
    expect(findPhoto(blank, [{ x0: 10, y0: 10, x1: 190, y1: 40 }])).toBeNull();
  });
});
