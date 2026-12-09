import { describe, expect, it } from "vitest";
import { formatPhone, sameNumber, toCanadianE164 } from "./phone";

describe("toCanadianE164", () => {
  it("accepts common formats", () => {
    expect(toCanadianE164("506 555 0123")).toBe("+15065550123");
    expect(toCanadianE164("(506) 555-0123")).toBe("+15065550123");
    expect(toCanadianE164("+1 506-555-0123")).toBe("+15065550123");
    expect(toCanadianE164("1-506-555-0123")).toBe("+15065550123");
  });
  it("rejects what can't be a number", () => {
    expect(toCanadianE164("555-0123")).toBeNull();
    expect(toCanadianE164("106 555 0123")).toBeNull();
    expect(toCanadianE164("506 155 0123")).toBeNull();
    expect(toCanadianE164("911 555 0123")).toBeNull();
    expect(toCanadianE164("+44 20 7946 0958")).toBeNull();
  });
  it("formats and compares", () => {
    expect(formatPhone("+15065550123")).toBe("(506) 555-0123");
    expect(sameNumber("15065550123", "+15065550123")).toBe(true);
    expect(sameNumber(null, "+15065550123")).toBe(false);
  });
});
