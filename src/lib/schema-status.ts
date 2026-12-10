import "server-only";
import { cacheLife } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/**
 * The newest migration this code needs. Raise it with every migration that adds something the
 * app calls (and update public.schema_version() in that migration).
 */
export const EXPECTED_SCHEMA_VERSION = 62;

/** What the database reports; null when it's older than the version check itself (0062). */
export async function databaseSchemaVersion(): Promise<number | null> {
  "use cache";
  cacheLife("minutes");
  const { data, error } = await createSupabasePublicClient().rpc("schema_version");
  return error || typeof data !== "number" ? null : data;
}

export async function schemaBehind(): Promise<{ behind: false } | { behind: true; have: number | null }> {
  const have = await databaseSchemaVersion().catch(() => null);
  return have != null && have >= EXPECTED_SCHEMA_VERSION ? { behind: false } : { behind: true, have };
}
