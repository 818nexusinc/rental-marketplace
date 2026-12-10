import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
const { utilisation } = await import("./insights");

describe("utilisation", () => {
  it("counts online and offline days against every unit", () => {
    expect(utilisation({ quantity_on_hand: 2, rented_days: 10, offline_days: 5 }, 30)).toBe(25);
  });
  it("never goes past 100 or divides by zero", () => {
    expect(utilisation({ quantity_on_hand: 1, rented_days: 40, offline_days: 0 }, 30)).toBe(100);
    expect(utilisation({ quantity_on_hand: 0, rented_days: 0, offline_days: 0 }, 30)).toBe(0);
  });
});
