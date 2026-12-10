import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({}));
vi.mock("@/modules/listings/service", () => ({}));
const { draftLanguage } = await import("./assistant");

describe("listing assistant language", () => {
  it("follows the vendor's language by default", () => {
    expect(draftLanguage("fr-CA", "")).toBe("Canadian French");
    expect(draftLanguage("en-CA", "")).toBe("English");
  });
  it("follows notes clearly written in the other language", () => {
    expect(draftLanguage("en-CA", "Tente 4 places en très bon état, avec les piquets")).toBe("Canadian French");
    expect(draftLanguage("fr-CA", "Four person tent in good condition with the poles and a tarp")).toBe("English");
  });
});
