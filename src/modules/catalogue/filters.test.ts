import { describe, expect, it } from "vitest";
import { browseHref, parseBrowseFilters } from "./filters";

describe("parseBrowseFilters", () => {
  it("keeps valid values", () => {
    expect(parseBrowseFilters({ q: "  party   tent ", category: "party-event", city: "Saint-Jean", mode: "rent", page: "2" }))
      .toEqual({ q: "party tent", category: "party-event", city: "Saint-Jean", mode: "rent", page: 2, near: null, lat: null, lng: null, radius: 25, minPrice: null, maxPrice: null, from: null, to: null, attrs: {}, sort: "new", view: "grid" });
    expect(parseBrowseFilters({ city: "Grand Falls-Grand-Sault" }).city).toBe("Grand Falls-Grand-Sault");
    expect(parseBrowseFilters({ city: "Édmundston" }).city).toBe("Édmundston");
  });
  it("drops junk", () => {
    expect(parseBrowseFilters({ category: "../etc", city: "%' or 1=1", mode: "steal", page: "-3" }))
      .toEqual({ q: "", category: null, city: null, mode: null, page: 1, near: null, lat: null, lng: null, radius: 25, minPrice: null, maxPrice: null, from: null, to: null, attrs: {}, sort: "new", view: "grid" });
    expect(parseBrowseFilters({ q: ["a", "b"] }).q).toBe("a");
  });
});

describe("near filters", () => {
  it("rounds the visitor's location; typed text wins over it", () => {
    expect(parseBrowseFilters({ lat: "46.08", lng: "-64.77", near: "Moncton" })).toMatchObject({ near: "Moncton", lat: null, lng: null });
    const f = parseBrowseFilters({ lat: "46.087812", lng: "-64.778213", near: "", radius: "10" });
    expect(f).toMatchObject({ lat: 46.09, lng: -64.78, near: null, radius: 10 });
    expect(browseHref(f)).toBe("/browse?lat=46.09&lng=-64.78&radius=10");
  });
  it("accepts postal codes and towns, rejects junk and odd radii", () => {
    expect(parseBrowseFilters({ near: "E1C 4P1" }).near).toBe("E1C 4P1");
    expect(parseBrowseFilters({ near: "<script>" }).near).toBeNull();
    expect(parseBrowseFilters({ lat: "200", lng: "0" }).lat).toBeNull();
    expect(parseBrowseFilters({ near: "Dieppe", radius: "7" }).radius).toBe(25);
  });
});

describe("advanced filters", () => {
  it("reads price, dates, category values, sort and view", () => {
    const f = parseBrowseFilters({ min: "10", max: "60", from: "2027-05-01", to: "2027-05-03", a_power_source: "Battery", a_bad: "", "a_X!": "y", sort: "price_asc", view: "map" });
    expect(f).toMatchObject({ minPrice: 10, maxPrice: 60, from: "2027-05-01", to: "2027-05-03", attrs: { power_source: "Battery" }, sort: "price_asc", view: "map" });
    expect(browseHref(f)).toBe("/browse?min=10&max=60&from=2027-05-01&to=2027-05-03&a_power_source=Battery&sort=price_asc&view=map");
  });
  it("drops bad dates and prices", () => {
    expect(parseBrowseFilters({ from: "2027-05-03", to: "2027-05-01", min: "-5", sort: "x", view: "x" })).toMatchObject({ from: null, to: null, minPrice: null, sort: "new", view: "grid" });
  });
});

describe("browseHref", () => {
  it("builds clean URLs", () => {
    expect(browseHref({})).toBe("/browse");
    expect(browseHref({ category: "tools-diy", mode: "buy", page: 1 })).toBe("/browse?category=tools-diy&mode=buy");
    expect(browseHref({ q: "tent", page: 3, lang: "fr" })).toBe("/browse?q=tent&page=3&lang=fr");
  });
});
