import { describe, expect, it } from "vitest";
import { channelFromSource, defaultShareText, isShareCode, shareIntent, shareUrl, toHandle } from "./links";

const base = "https://example.ca";
const listing = { kind: "listing" as const, shareCode: "7KQ2M9XF" };

describe("share links", () => {
  it("builds tagged listing and storefront URLs", () => {
    expect(shareUrl(base, listing, "facebook")).toBe(
      "https://example.ca/l/7KQ2M9XF?utm_source=facebook&utm_medium=social_share&utm_campaign=listing&ref=vendor",
    );
    expect(shareUrl(base, { kind: "storefront", handle: "moncton-party" }, "whatsapp", "customer")).toContain("/v/moncton-party?utm_source=whatsapp");
  });

  it("gives intent URLs per platform and copy-link for Instagram", () => {
    expect(shareIntent(base, listing, "facebook", "x").href).toMatch(/^https:\/\/www\.facebook\.com\/sharer/);
    expect(shareIntent(base, listing, "whatsapp", "Tables").href).toContain("wa.me/?text=Tables%20https");
    expect(shareIntent(base, listing, "instagram", "x").href).toBeNull();
    expect(shareIntent(base, listing, "instagram", "x").url).toContain("utm_source=instagram");
  });

  it("maps sources to channels", () => {
    expect(channelFromSource("Facebook")).toBe("facebook");
    expect(channelFromSource("ig")).toBe("instagram");
    expect(channelFromSource("newsletter")).toBe("other");
    expect(channelFromSource(null)).toBeNull();
  });

  it("validates share codes and normalizes handles", () => {
    expect(isShareCode("7KQ2M9XF")).toBe(true);
    expect(isShareCode("7KQ2M9XI")).toBe(false); // I is excluded
    expect(toHandle("Location Équipement Dieppe!")).toBe("location-equipement-dieppe");
    expect(toHandle("!")).toBeNull();
  });

  it("writes share text in English and French", () => {
    const l = { title: "Folding tables", vendorName: "Moncton Party", canRent: true, canBuy: true };
    expect(defaultShareText("en-CA", l)).toBe("Folding tables, for rent or sale from Moncton Party");
    expect(defaultShareText("fr-CA", { ...l, canBuy: false })).toBe("Folding tables, à louer chez Moncton Party");
  });
});
