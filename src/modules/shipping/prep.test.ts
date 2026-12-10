import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({}));
const { measure, shippingStatus } = await import("./prep");

describe("shipping prep", () => {
  it("reads measurements with a dot or a comma and refuses junk", () => {
    expect(measure("40", 300)).toBe(40);
    expect(measure("3,5", 70)).toBe(3.5);
    expect(measure("0", 70)).toBeNull();
    expect(measure("500", 300)).toBeNull();
    expect(measure("abc", 70)).toBeNull();
  });
  it("stays off until a shipping adapter exists, whatever the mode", () => {
    expect(shippingStatus({ FREIGHTCOM_MODE: "production" }).on).toBe(false);
  });
});
