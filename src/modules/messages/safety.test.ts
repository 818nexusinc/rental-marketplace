import { describe, expect, it } from "vitest";
import { flagNote, messageFlags } from "./safety";

describe("message safety flags", () => {
  it("spots off-platform payment requests in English and French", () => {
    expect(messageFlags("Just e-transfer me")).toEqual(["payment"]);
    expect(messageFlags("Je préfère un virement Interac")).toEqual(["payment"]);
    expect(messageFlags("cash only")).toEqual(["payment"]);
  });
  it("spots phone numbers and emails", () => {
    expect(messageFlags("call me at 506-555-0123")).toEqual(["contact"]);
    expect(messageFlags("mail me: a.b@example.ca")).toEqual(["contact"]);
  });
  it("leaves ordinary messages alone", () => {
    expect(messageFlags("See you Saturday at 10")).toEqual([]);
    expect(flagNote([], false)).toBeNull();
  });
  it("puts the payment warning first", () => {
    expect(flagNote(["payment", "contact"], false)).toMatch(/only pay on the platform/);
  });
});
