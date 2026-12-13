import { describe, expect, it } from "vitest";
import { budgetCents, modeForWants, requestErrorCode, requestSchema } from "./schema";

const base = { title: "Pressure washer", details: "", category: "", wants: ["rent"], budget: "", from: "", to: "", city: "Moncton", postalCode: "E1C 4B2" };

describe("item request form", () => {
  it("accepts a simple request", () => expect(requestSchema.safeParse(base).success).toBe(true));
  it("needs at least one way to get it", () => expect(requestSchema.safeParse({ ...base, wants: [] }).success).toBe(false));
  it("checks the postal code shape", () => expect(requestSchema.safeParse({ ...base, postalCode: "12345" }).success).toBe(false));
  it("rejects an end date before the start", () => expect(requestSchema.safeParse({ ...base, from: "2027-01-10", to: "2027-01-05" }).success).toBe(false));
  it("reads budgets", () => {
    expect(budgetCents("")).toBeNull();
    expect(budgetCents("$1,250.5")).toBe(125050);
  });
  it("starts the listing in the first wished-for mode", () => {
    expect(modeForWants(["buy", "rent"])).toBe("rent");
    expect(modeForWants(["buy"])).toBe("sell");
    expect(modeForWants(["free"])).toBe("give");
  });
  it("maps database errors", () => {
    expect(requestErrorCode("contact_details_blocked")).toBe("contact_details_blocked");
    expect(requestErrorCode("boom")).toBe("failed");
  });
});
