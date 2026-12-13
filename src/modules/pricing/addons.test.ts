import { describe, expect, it } from "vitest";
import { priceAddons } from "./addons";

const list = [
  { id: "a", name: "Battery", price_cents: 1000, per_day: false, max_quantity: 2 },
  { id: "b", name: "Stand", price_cents: 500, per_day: true, max_quantity: 1 },
];
describe("priceAddons", () => {
  it("prices per rental and per day", () => {
    expect(priceAddons(list, [{ id: "a", qty: 2 }, { id: "b", qty: 1 }], 3)).toEqual({
      lines: [{ id: "a", name: "Battery", quantity: 2, cents: 2000 }, { id: "b", name: "Stand", quantity: 1, cents: 1500 }], cents: 3500 });
  });
  it("refuses unknown add-ons or too many", () => {
    expect(priceAddons(list, [{ id: "zz", qty: 1 }], 1)).toEqual({ error: "invalid_addons" });
    expect(priceAddons(list, [{ id: "a", qty: 3 }], 1)).toEqual({ error: "invalid_addons" });
  });
});
