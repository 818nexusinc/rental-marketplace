import { describe, expect, it } from "vitest";
import { conditionFrom, dedupe, fixFacebookText, guessCategory, listingsFromJson, parsePastedListing, priceToCents, stripContact } from "./facebook-import";

describe("Facebook import", () => {
  it("repairs Facebook's garbled accents", () => {
    expect(fixFacebookText("Table de cafÃ©")).toBe("Table de café");
    expect(fixFacebookText("Plain text")).toBe("Plain text");
  });

  it("reads prices in Facebook's formats", () => {
    expect(priceToCents("$1,250")).toBe(125000);
    expect(priceToCents("CA$40")).toBe(4000);
    expect(priceToCents("40,50 $")).toBe(4050);
    expect(priceToCents(25)).toBe(2500);
    expect(priceToCents({ amount: "19.99", currency: "CAD" })).toBe(1999);
    expect(priceToCents("Free")).toBe(0);
    expect(priceToCents("ask")).toBeNull();
  });

  it("takes contact details and outside payment out of the text", () => {
    const r = stripContact("Solid oak table. Call 506-555-0123 anytime.\nPickup in Riverview.\nE-transfer only");
    expect(r.text).toBe("Solid oak table.\nPickup in Riverview.");
    expect(r.removed).toBe(2);
  });

  it("finds listings anywhere in a download file, with their photos", () => {
    const json = {
      marketplace_items_sold: [
        { title: "Dewalt drill", price: "$80", description: "Barely used. Text me 5065550123",
          attachments: [{ data: [{ media: { uri: "your_facebook_activity/marketplace/photos/a1.jpg" } }] }] },
        { title: "Kids bike", price: "Free", description: "" },
      ],
      other: { name: "Not a listing" },
    };
    const items = listingsFromJson(json, "your_facebook_activity/marketplace/items_sold.json");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: "Dewalt drill", priceCents: 8000, category: "tools-diy", likelyOwn: true, removed: 1,
      photos: ["your_facebook_activity/marketplace/photos/a1.jpg"], description: "Barely used." });
    expect(items[1]).toMatchObject({ priceCents: 0, category: "sports-fitness" });
  });

  it("doesn't preselect things the person bought", () => {
    const [it0] = listingsFromJson([{ title: "Couch", price: "$100" }], "marketplace/items_bought.json");
    expect(it0.likelyOwn).toBe(false);
  });

  it("keeps the fuller copy of a duplicate", () => {
    const base = { source: "a", priceCents: 100, photos: [], category: "furniture", likelyOwn: true, removed: 0 };
    expect(dedupe([{ ...base, title: "Desk", description: "" }, { ...base, title: "desk", description: "Pine desk" }])).toHaveLength(1);
  });

  it("parses a listing pasted from Facebook", () => {
    const p = parsePastedListing(`Coleman 6-person tent
CA$120
Listed 3 days ago in Moncton, NB
Send seller a message
Is this still available?
Condition: Used - like new
Used twice. Message me on messenger.
All poles and pegs included.`)!;
    expect(p).toMatchObject({ title: "Coleman 6-person tent", priceCents: 12000, category: "camping-outdoor" });
    expect(p.description).toContain("All poles and pegs included.");
    expect(p.description).not.toMatch(/messenger/i);
    expect(p.removed).toBe(1);
    expect(p.description).toContain("Condition: Used - like new");
    expect(conditionFrom(p.description)).toBe("like_new");
  });

  it("guesses categories, with a fallback", () => {
    expect(guessCategory("IKEA dresser")).toBe("furniture");
    expect(guessCategory("Mystery item")).toBe("home-garden");
  });
});
