import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
const { dayList, usageByDay } = await import("./blocks");

describe("store calendar helpers", () => {
  it("lists days across a month end", () => {
    expect(dayList("2032-01-30", 4)).toEqual(["2032-01-30", "2032-01-31", "2032-02-01", "2032-02-02"]);
  });
  it("adds up units per day from bookings and blocks", () => {
    const base = { title: "Tent", share_code: "AAAA1111", on_hand: 2, label: null, block_id: null, order_number: null };
    const u = usageByDay([
      { ...base, product_id: "p", kind: "booking", starts_on: "2032-05-01", ends_on: "2032-05-02", quantity: 1 },
      { ...base, product_id: "p", kind: "maintenance", starts_on: "2032-05-02", ends_on: "2032-05-02", quantity: 1 },
    ]);
    expect(u.get("p")?.get("2032-05-01")).toBe(1);
    expect(u.get("p")?.get("2032-05-02")).toBe(2);
    expect(u.get("p")?.get("2032-05-03")).toBeUndefined();
  });
});
