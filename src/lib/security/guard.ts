import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";

/**
 * The visitor's IP, hashed with a server secret so raw IPs are never stored. Vercel sets
 * x-forwarded-for / x-real-ip; locally there is none.
 */
export async function visitorKey(h?: Headers): Promise<string> {
  const hdrs = h ?? (await headers());
  const ip = hdrs.get("x-real-ip") ?? hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "rm";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 40);
}

/**
 * Counts one try against a limit (database-backed, shared by every server). True = go ahead.
 * If the limiter itself can't be reached it lets the request through: Supabase and the database
 * triggers still have their own limits, and a broken limiter must not lock everyone out.
 */
export async function rateLimit(bucket: string, actor: string, max: number, seconds: number): Promise<boolean> {
  if (serviceKeyProblem()) return true;
  const { data, error } = await createSupabaseAdminClient().rpc("rate_limit_hit", { p_bucket: bucket, p_actor: actor, p_max: max, p_seconds: seconds });
  if (error) return true;
  return data !== false;
}

/** Field names the bot trap adds to a form (see components/bot-trap.tsx). */
export const TRAP_FIELD = "website_url";
export const TRAP_TIME = "form_shown_at";

/**
 * True when a form looks automated: the hidden field humans never see was filled in, or it was
 * sent faster than a person could (under 2 seconds after it appeared).
 */
export function looksLikeBot(form: FormData, now = Date.now()): boolean {
  if (String(form.get(TRAP_FIELD) ?? "").trim() !== "") return true;
  const shown = Number(form.get(TRAP_TIME));
  return Number.isFinite(shown) && shown > 0 && now - shown < 2000;
}

/** Cloudflare Turnstile is on only when both keys are set (it needs a Cloudflare account). */
export const turnstileOn = () => Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

/** Checks the Turnstile token when Turnstile is on; always passes when it's off. */
export async function humanCheck(form: FormData, ip?: string): Promise<boolean> {
  if (!turnstileOn()) return true;
  const token = String(form.get("cf-turnstile-response") ?? "");
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token, ...(ip ? { remoteip: ip } : {}) });
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}
