import { describe, expect, it } from "vitest";
import { browseHref, parseBrowseFilters } from "./filters";

describe("parseBrowseFilters", () => {
  it("keeps valid values", () => {
    expect(parseBrowseFilters({ q: "  party   tent ", category: "party-event", city: "Saint-Jean", mode: "rent", page: "2" }))
      .toEqual({ q: "party tent", category: "party-event", city: "Saint-Jean", mode: "rent", page: 2 });
    expect(parseBrowseFilters({ city: "Grand Falls-Grand-Sault" }).city).toBe("Grand Falls-Grand-Sault");
    expect(parseBrowseFilters({ city: "Édmundston" }).city).toBe("Édmundston");
  });
  it("drops junk", () => {
    expect(parseBrowseFilters({ category: "../etc", city: "%' or 1=1", mode: "steal", page: "-3" }))
      .toEqual({ q: "", category: null, city: null, mode: null, page: 1 });
    expect(parseBrowseFilters({ q: ["a", "b"] }).q).toBe("a");
  });
});

describe("browseHref", () => {
  it("builds clean URLs", () => {
    expect(browseHref({})).toBe("/browse");
    expect(browseHref({ category: "tools-diy", mode: "buy", page: 1 })).toBe("/browse?category=tools-diy&mode=buy");
    expect(browseHref({ q: "tent", page: 3, lang: "fr" })).toBe("/browse?q=tent&page=3&lang=fr");
  });
});
