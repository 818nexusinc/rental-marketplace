import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

/**
 * Service-role client for trusted server work only: provider webhooks, ledger postings,
 * reservations. Bypasses RLS, so never pass user-controlled filters through unchecked and
 * never import this from client components or AI tool handlers.
 */
export function createSupabaseAdminClient() {
  const env = serverEnv();
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Why the service-role client can't work, or null if the key looks usable. Supabase service keys
 * are either legacy JWTs ("eyJ...") or new secret keys ("sb_secret_..."); anything else is a
 * placeholder. Lets staff pages explain a setup gap instead of crashing.
 */
export function serviceKeyProblem(source: Record<string, string | undefined> = process.env): string | null {
  const key = source.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return "SUPABASE_SERVICE_ROLE_KEY is not set in this deployment's environment.";
  if (!key.startsWith("eyJ") && !key.startsWith("sb_secret_")) {
    return "SUPABASE_SERVICE_ROLE_KEY doesn't look like a Supabase service key (it should start with eyJ or sb_secret_). It may still be a placeholder.";
  }
  return null;
}
