import { describe, expect, it } from "vitest";
import { siteUrl } from "./env";

describe("siteUrl", () => {
  it("uses the preview's own branch URL on Vercel previews", () => {
    expect(siteUrl({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "app-git-x.vercel.app", NEXT_PUBLIC_SITE_URL: "https://example.ca" }))
      .toBe("https://app-git-x.vercel.app");
  });
  it("uses the configured URL in production, else Vercel's production domain", () => {
    expect(siteUrl({ VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://example.ca/" })).toBe("https://example.ca");
    expect(siteUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "app-ruddy.vercel.app" })).toBe("https://app-ruddy.vercel.app");
  });
  it("falls back to localhost", () => {
    expect(siteUrl({})).toBe("http://localhost:3000");
  });
});
