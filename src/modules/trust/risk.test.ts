import { describe, expect, it } from "vitest";
import { assessRisk, type RiskSignals } from "./risk";

const ok: RiskSignals = { offerType: "rent", valueCents: 10_000, accountAgeDays: 30, ordersLast24h: 1, lateReturns: 0, problemReturns: 0 };

describe("risk rules", () => {
  it("lets ordinary orders through with no reasons", () => {
    expect(assessRisk(ok)).toMatchObject({ outcome: "proceed", reasons: [] });
  });
  it("sends repeat problems and bursts to a person, with reasons", () => {
    const v = assessRisk({ ...ok, problemReturns: 2, ordersLast24h: 6 });
    expect(v.outcome).toBe("manual_review");
    expect(v.reasons).toEqual(["2 past returns with a reported problem", "6 orders in the last 24 hours"]);
  });
  it("checks brand-new accounts only for costly items", () => {
    expect(assessRisk({ ...ok, accountAgeDays: 0, valueCents: 50_000 }).outcome).toBe("proceed");
    expect(assessRisk({ ...ok, accountAgeDays: 0, valueCents: 50_001, offerType: "sale" }).reasons).toEqual(["account less than a day old, price over $500"]);
  });
  it("tolerates a couple of late returns", () => {
    expect(assessRisk({ ...ok, lateReturns: 2 }).outcome).toBe("proceed");
    expect(assessRisk({ ...ok, lateReturns: 3 }).outcome).toBe("manual_review");
  });
});
