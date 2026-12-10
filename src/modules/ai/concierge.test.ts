import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/modules/listings/service", () => ({}));
vi.mock("./runner", () => ({}));
const { conciergeUrl } = await import("./concierge");

describe("concierge filters", () => {
  it("builds a browse URL from cleaned filters", () => {
    expect(conciergeUrl({ keywords: "tent <script>", category: "camping-outdoor", mode: "rent", city: "Dieppe" }, false))
      .toBe("/browse?q=tent+script&category=camping-outdoor&mode=rent&near=Dieppe&ai=1");
  });
  it("drops anything that isn't a clean value", () => {
    expect(conciergeUrl({ keywords: "", category: "Bad Slug!", mode: null, city: "<x>" }, true)).toBe("/browse?ai=1&lang=fr");
  });
});
