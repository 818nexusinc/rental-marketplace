import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

/**
 * Anonymous, cookie-free client for public pages (shared listing and storefront links).
 * Reads only the public_* views, so results are safe to cache and show to strangers.
 */
export function createSupabasePublicClient() {
  const env = serverEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Public URL of a file in a public storage bucket (listing photos, logos). */
export function publicStorageUrl(path: string, bucket = "listing-photos"): string {
  const env = serverEnv();
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}
