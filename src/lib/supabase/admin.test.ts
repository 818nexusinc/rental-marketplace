import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { serviceKeyProblem } = await import("./admin");

describe("serviceKeyProblem", () => {
  it("flags a missing key", () => expect(serviceKeyProblem({})).toMatch(/not set/));
  it("flags a placeholder", () => expect(serviceKeyProblem({ SUPABASE_SERVICE_ROLE_KEY: "your-service-role-key" })).toMatch(/placeholder/));
  it("accepts a legacy JWT key", () => expect(serviceKeyProblem({ SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOi.x.y" })).toBeNull());
  it("accepts a new secret key", () => expect(serviceKeyProblem({ SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc" })).toBeNull());
});
