import { describe, expect, it } from "vitest";
import { draftSchema, tidyDraft, type ListingDraft } from "./assistant-schema";

const base: ListingDraft = {
  category: "tools-diy", title: "  Bosch hammer drill  ", description: "Corded hammer drill with case.", condition: "good",
  brand: " Bosch ", model: "", suggested_daily_rate_dollars: 17.4, suggested_deposit_dollars: 52, suggested_sale_price_dollars: -3,
  check_before_publishing: ["Add the model number", "Say which bits are included", "Photo of the cord", "extra"],
};

describe("AI listing drafts", () => {
  it("tidies text and rounds money to sensible steps", () => {
    const d = tidyDraft(base);
    expect(d.title).toBe("Bosch hammer drill");
    expect(d.brand).toBe("Bosch");
    expect(d.model).toBeNull();
    expect(d.suggested_daily_rate_dollars).toBe(17);
    expect(d.suggested_deposit_dollars).toBe(50);
    expect(d.suggested_sale_price_dollars).toBeNull();
    expect(d.check_before_publishing).toHaveLength(3);
  });
  it("only accepts known categories and conditions", () => {
    const schema = draftSchema(["tools-diy", "party-event"]);
    expect(schema.safeParse(base).success).toBe(true);
    expect(schema.safeParse({ ...base, category: "weapons" }).success).toBe(false);
    expect(schema.safeParse({ ...base, condition: "mint" }).success).toBe(false);
  });
});
