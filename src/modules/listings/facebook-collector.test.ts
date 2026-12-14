import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bookmarkletHref, COLLECTOR_JS, isFacebookPhotoUrl, readCollected, type CollectedListing } from "./facebook-collector";

type Api = { extractItem: (html: string, id?: string) => CollectedListing; idsFrom: (hrefs: string[], html?: string) => string[]; cardFromText: (t: string) => { title: string; priceText: string; price: number | null; sold: boolean } };
// The same code that goes in the bookmark, run in test mode.
const api = new Function(`return ${COLLECTOR_JS}`)()("https://pluvo.ca", true) as Api;
const page = readFileSync(new URL("./__fixtures__/fb-item-page.html", import.meta.url), "utf8");

describe("Facebook collector: reading a listing page", () => {
  it("reads title, description, price, condition, place, seller and every listing photo", () => {
    const it = api.extractItem(page, "1479273770838010");
    expect(it.title).toBe("Coleman 6-person tent – like new");
    expect(it.description).toBe("Used twice, camping at Fundy.\nAll poles and pegs included.\nPick up in Riverview. Call 506-555-0142.");
    expect(it.price).toBe(120);
    expect(it.priceText).toBe("CA$120");
    expect(it.condition).toBe("like_new");
    expect(it.place).toBe("Riverview, NB");
    expect(it.seller).toBe("100012345678901");
    expect(it.viewerIsSeller).toBe(true);
    expect(it.sold).toBe(false);
    expect(it.photos).toEqual([
      "https://scontent.fyqm1-1.fna.fbcdn.net/v/t45.5328-15/photo1.jpg?stp=dst-jpg_p720x720&_nc_cat=1&oh=00_AaB&oe=6A1B2C3D",
      "https://scontent.fyqm1-1.fna.fbcdn.net/v/t45.5328-15/photo2.jpg?oh=00_AaC&oe=6A1B2C3D",
    ]);
  });

  it("falls back to the page's share preview when the listing data is missing", () => {
    const bare = page.replace(/<script[\s\S]*<\/script>/, "");
    const it = api.extractItem(bare, "1");
    expect(it.title).toBe("Coleman 6-person tent");
    expect(it.description).toBe("Used twice. All poles and pegs included.");
    expect(it.photos).toEqual(["https://scontent.fyqm1-1.fna.fbcdn.net/v/t45.5328-4/og.jpg?stp=dst-jpg&oh=00_ab&oe=6A1B2C3D"]);
    expect(it.price).toBeNull();
  });

  it("reads a free item", () => {
    const free = page.replace('"amount":"120.00"', '"amount":"0.00"').replace("CA$120", "Free");
    expect(api.extractItem(free).price).toBe(0);
  });

  it("finds listing ids from Your listings links and page data", () => {
    expect(api.idsFrom(["/marketplace/item/1479273770838010/?ref=selling", "/marketplace/edit/?listing_id=2233445566778899", "/marketplace/you/selling", "/marketplace/item/1479273770838010/"],
      '{"listing_id":"998877665544"}')).toEqual(["1479273770838010", "2233445566778899", "998877665544"]);
  });
});

describe("Facebook collector: Your listings page", () => {
  it("finds listing numbers in other link shapes and in the page's data", () => {
    expect(api.idsFrom(["/marketplace/you/selling/item/123456789012/", "https://www.facebook.com/marketplace/edit/?item_id=234567890123&ref=x", "/commerce/listing/345678901234/"],
      '{"__typename":"GroupCommerceProductItem","id":"456789012345"} {"id":"567890123456","__typename":"MarketplaceListing"} {"marketplace_listing_id":"678901234567"} {"id":"999","__typename":"User"}'))
      .toEqual(["123456789012", "234567890123", "345678901234", "678901234567", "456789012345", "567890123456"]);
  });

  it("reads title, price and sold from a listing card's text", () => {
    expect(api.cardFromText("Coleman 6-person tent\nCA$120\nActive\nListed on 12/02\n14 clicks on listing\nMark as sold\nShare")).toEqual({ title: "Coleman 6-person tent", priceText: "CA$120", price: 120, sold: false });
    expect(api.cardFromText("Sold\nOak table\n$1,250")).toEqual({ title: "Oak table", priceText: "$1,250", price: 1250, sold: true });
    expect(api.cardFromText("Snow blower\nCA$400\nSold · Listed on 12/02").sold).toBe(true);
    expect(api.cardFromText("Jouets pour enfants\nGratuit\nActif")).toEqual({ title: "Jouets pour enfants", priceText: "Gratuit", price: 0, sold: false });
    expect(api.cardFromText("Vélo de route\n250 $\nPublié il y a 3 jours")).toEqual({ title: "Vélo de route", priceText: "250 $", price: 250, sold: false });
  });
});

describe("Facebook collector: the bookmark and what Pluvo accepts", () => {
  it("builds a bookmark that points back to this site and is valid JavaScript", () => {
    const href = bookmarkletHref("https://pluvo.ca/");
    expect(href.startsWith("javascript:")).toBe(true);
    const code = decodeURIComponent(href.slice("javascript:".length));
    expect(code).toContain('"https://pluvo.ca", false');
    expect(() => new Function(code)).not.toThrow();
  });

  it("accepts photos only from Facebook's image servers", () => {
    expect(isFacebookPhotoUrl("https://scontent.fyqm1-1.fna.fbcdn.net/v/x.jpg")).toBe(true);
    expect(isFacebookPhotoUrl("http://scontent.fbcdn.net/x.jpg")).toBe(false);
    expect(isFacebookPhotoUrl("https://fbcdn.net.evil.com/x.jpg")).toBe(false);
    expect(isFacebookPhotoUrl("https://user:pw@scontent.fbcdn.net/x.jpg")).toBe(false);
    expect(isFacebookPhotoUrl("https://169.254.169.254/latest")).toBe(false);
  });

  it("checks and trims what arrives, dropping anything unsafe", () => {
    const got = readCollected({ items: [
      { id: "12", title: "Tent", description: "x".repeat(9000), price: 120, condition: "like_new", photos: ["https://scontent.fbcdn.net/a.jpg", "https://evil.example/b.jpg", 5] },
      { title: "" }, "junk", { title: "Chair", price: -4, condition: "mint" },
    ] });
    expect(got).toHaveLength(2);
    expect(got[0].description).toHaveLength(6000);
    expect(got[0].photos).toEqual(["https://scontent.fbcdn.net/a.jpg"]);
    expect(got[1]).toMatchObject({ title: "Chair", price: null, condition: null, partial: false });
    expect(readCollected({ items: [{ title: "Card only", partial: true }] })[0].partial).toBe(true);
    expect(readCollected(null)).toEqual([]);
  });
});
