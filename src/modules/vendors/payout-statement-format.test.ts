import { describe, expect, it } from "vitest";
import { monthRange, monctonToday, statementCsv, statementTotals, type StatementRow } from "./payout-statement-format";

const rows: StatementRow[] = [
  { happened_at: "2026-12-02T15:00:00Z", kind: "payout", order_number: "RM-1", gross_cents: 4000, commission_cents: 400, amount_cents: 3600, stripe_reference: "tr_1", is_sandbox: true },
  { happened_at: "2026-12-05T15:00:00Z", kind: "taken_back", order_number: "RM-1", gross_cents: null, commission_cents: null, amount_cents: -1800, stripe_reference: "trr_1", is_sandbox: true },
];

describe("monthRange", () => {
  it("parses a month and its neighbours", () => {
    expect(monthRange("2026-02", "2026-12-09")).toEqual({ month: "2026-02", from: "2026-02-01", to: "2026-02-28", prev: "2026-01", next: "2026-03" });
    expect(monthRange("2026-12", "x").next).toBe("2027-01");
    expect(monthRange("2026-01", "x").prev).toBe("2025-12");
  });
  it("falls back to today's month", () => {
    expect(monthRange("junk", "2026-12-09").month).toBe("2026-12");
    expect(monthRange(undefined, "2026-12-09").to).toBe("2026-12-31");
  });
});

describe("statementTotals", () => {
  it("adds payouts and subtracts take-backs", () => {
    expect(statementTotals(rows)).toEqual({ paidOut: 3600, takenBack: 1800, gross: 4000, commission: 400, net: 1800 });
  });
});

describe("statementCsv", () => {
  it("writes dollars and labels", () => {
    const csv = statementCsv(rows, false).split("\r\n");
    expect(csv[0]).toContain('"Order"');
    expect(csv[1]).toContain('"Payout","RM-1","40.00","4.00","36.00","tr_1","yes"');
    expect(csv[2]).toContain('"Taken back","RM-1","","","-18.00"');
  });
  it("neutralises formulas in text", () => {
    expect(statementCsv([{ ...rows[0], order_number: "=HYPERLINK(1)" }], false)).toContain(`"'=HYPERLINK(1)"`);
  });
  it("uses French headers", () => {
    expect(statementCsv([], true)).toContain('"Commande"');
  });
});

describe("monctonToday", () => {
  it("uses Moncton time", () => {
    expect(monctonToday(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12-31");
  });
});
