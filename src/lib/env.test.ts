import { describe, expect, it } from "vitest";
import { serverEnv } from "./env";

describe("serverEnv", () => {
  it("defaults every provider to disabled", () => {
    const env = serverEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" });
    expect(env.STRIPE_CONNECT_MODE).toBe("disabled");
    expect(env.FREIGHTCOM_MODE).toBe("disabled");
  });
  it("names missing variables without echoing values", () => {
    expect(() => serverEnv({ SUPABASE_SERVICE_ROLE_KEY: "secret-value" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() => serverEnv({ SUPABASE_SERVICE_ROLE_KEY: "secret-value" })).not.toThrow(/secret-value/);
  });
});
