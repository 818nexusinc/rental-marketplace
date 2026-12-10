import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
const { dollarsToCents } = await import("./quotes");

describe("quote amounts", () => {
  it("reads dollars in English and French styles", () => {
    expect(dollarsToCents("250")).toBe(25000);
    expect(dollarsToCents("$249.99")).toBe(24999);
    expect(dollarsToCents("249,5")).toBe(24950);
  });
  it("refuses junk and absurd amounts", () => {
    expect(dollarsToCents("abc")).toBeNull();
    expect(dollarsToCents("1e5")).toBeNull();
    expect(dollarsToCents("12345678")).toBeNull();
  });
});
