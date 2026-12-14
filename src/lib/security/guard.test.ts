import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}), serviceKeyProblem: () => "off" }));
const { looksLikeBot, TRAP_FIELD, TRAP_TIME, rateLimit, humanCheck } = await import("./guard");

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

describe("bot trap", () => {
  it("flags a filled hidden field", () => expect(looksLikeBot(form({ [TRAP_FIELD]: "http://spam" }))).toBe(true));
  it("flags a form sent too fast", () => expect(looksLikeBot(form({ [TRAP_TIME]: "1000" }), 1500)).toBe(true));
  it("lets a person through", () => expect(looksLikeBot(form({ [TRAP_FIELD]: "", [TRAP_TIME]: "1000" }), 9000)).toBe(false));
  it("doesn't block when the time is missing (no JavaScript)", () => expect(looksLikeBot(form({}))).toBe(false));
});

describe("limits and human checks when switched off", () => {
  it("rate limit passes without the service key", async () => expect(await rateLimit("x", "y", 1, 60)).toBe(true));
  it("Turnstile passes when not configured", async () => expect(await humanCheck(form({}))).toBe(true));
});
