import { describe, expect, it } from "vitest";
import { EXPORT_SECTIONS, exportFilename } from "./schema";

describe("data export", () => {
  it("names the file by date", () => {
    expect(exportFilename(new Date("2026-12-09T15:00:00Z"))).toBe("my-marketplace-data-2026-12-09.json");
  });
  it("covers every personal table", () => {
    expect(EXPORT_SECTIONS).toEqual(expect.arrayContaining(["profile", "home_address", "orders", "messages_sent", "reviews", "verifications"]));
  });
});
