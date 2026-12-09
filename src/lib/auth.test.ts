import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
import { safeNext } from "./auth";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/sell/onboarding")).toBe("/sell/onboarding");
  });
  it("blocks open redirects", () => {
    expect(safeNext("https://evil.example")).toBe("/account");
    expect(safeNext("//evil.example")).toBe("/account");
    expect(safeNext("/\\evil.example")).toBe("/account");
    expect(safeNext(null, "/")).toBe("/");
  });
});
