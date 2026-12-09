import { describe, expect, it } from "vitest";
import { centsToDollars, dollarsToCents, listingSchema, toSaveListingArgs } from "./schema";
import { newPhotoPath, sniffPhotoType } from "./photos";

const ORG = "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b";

const base = {
  organizationId: ORG,
  category: "tools-diy",
  title: "Cordless drill",
  description: "",
  condition: "good",
  brand: "",
  model: "",
  photoPaths: [`${ORG}/a.webp`],
  rents: true,
  dailyRate: "15",
  sells: false,
  quantity: "1",
  intent: "publish",
};

describe("dollarsToCents", () => {
  it("parses common ways of typing a price", () => {
    expect(dollarsToCents("25")).toBe(2500);
    expect(dollarsToCents("25.5")).toBe(2550);
    expect(dollarsToCents("$1,200.00")).toBe(120000);
    expect(dollarsToCents(" 0.99 ")).toBe(99);
  });
  it("treats blank as no price and rejects junk", () => {
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents(undefined)).toBeNull();
    expect(dollarsToCents("12.345")).toBeNaN();
    expect(dollarsToCents("-5")).toBeNaN();
    expect(dollarsToCents("ten")).toBeNaN();
  });
  it("round-trips for the edit form", () => {
    expect(centsToDollars(2500)).toBe("25");
    expect(centsToDollars(2550)).toBe("25.50");
    expect(centsToDollars(null)).toBe("");
  });
});

describe("listingSchema", () => {
  it("accepts a rental and builds the database arguments", () => {
    const v = listingSchema.parse({ ...base, weeklyRate: "80", deposit: "50" });
    const args = toSaveListingArgs(v);
    expect(args.p_rent).toEqual({ daily_rate_cents: 1500, weekly_rate_cents: 8000, deposit_cents: 5000, min_rental_days: 1, booking_mode: "instant" });
    expect(args.p_sale).toBeNull();
    expect(args.p_publish).toBe(true);
    expect(args.p_product_id).toBeNull();
  });

  it("needs rent or sell, and a price for each", () => {
    const none = listingSchema.safeParse({ ...base, rents: false });
    expect(none.success).toBe(false);
    const noSale = listingSchema.safeParse({ ...base, sells: true, salePrice: "" });
    expect(noSale.error?.issues.map((i) => i.path[0])).toContain("salePrice");
  });

  it("lists a giveaway as a $0 sale with no rental", () => {
    const r = listingSchema.parse({ ...base, rents: false, gives: true });
    const args = toSaveListingArgs(r);
    expect(args.p_sale).toEqual({ sale_price_cents: 0 });
    expect(args.p_rent).toBeNull();
    expect(listingSchema.safeParse({ ...base, gives: true }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, rents: false, sells: true, salePrice: "0" }).success).toBe(false);
  });

  it("needs a photo to publish but not to save a draft", () => {
    expect(listingSchema.safeParse({ ...base, photoPaths: [] }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, photoPaths: [], intent: "draft" }).success).toBe(true);
  });

  it("refuses photos from another store's folder", () => {
    const r = listingSchema.safeParse({ ...base, photoPaths: ["00000000-0000-0000-0000-000000000000/a.webp"] });
    expect(r.error?.issues[0].path[0]).toBe("photoPaths");
  });

  it("keeps a weekly price at or under seven days", () => {
    const r = listingSchema.safeParse({ ...base, weeklyRate: "200" });
    expect(r.error?.issues[0].path[0]).toBe("weeklyRate");
  });
});

describe("photos", () => {
  it("recognises image types by their bytes", () => {
    expect(sniffPhotoType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("webp");
    expect(sniffPhotoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffPhotoType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffPhotoType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
  it("puts new photos in the store's folder", () => {
    expect(newPhotoPath(ORG, "webp", "abc")).toBe(`${ORG}/abc.webp`);
  });
});
