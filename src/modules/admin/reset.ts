import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Buckets holding what people and stores uploaded. site-assets (the logo) is kept. */
export const USER_BUCKETS = ["listing-photos", "vendor-logos", "listing-files", "inspection-photos", "insurance-certificates", "store-documents"] as const;

/** Every file path in a bucket, walking folders (Storage lists one folder at a time). */
async function allPaths(bucket: string, prefix = "", depth = 0): Promise<string[]> {
  if (depth > 6) return [];
  const db = createSupabaseAdminClient();
  const out: string[] = [];
  for (let offset = 0; offset < 100_000; offset += 1000) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error || !data?.length) break;
    for (const f of data) {
      const path = prefix ? `${prefix}/${f.name}` : f.name;
      // Folders come back without an id.
      if (f.id) out.push(path);
      else out.push(...(await allPaths(bucket, path, depth + 1)));
    }
    if (data.length < 1000) break;
  }
  return out;
}

/** Deletes every uploaded file. Best effort: returns how many went, per bucket. */
export async function clearUploadedFiles(): Promise<Record<string, number>> {
  const db = createSupabaseAdminClient();
  const result: Record<string, number> = {};
  for (const bucket of USER_BUCKETS) {
    const paths = await allPaths(bucket).catch(() => []);
    let n = 0;
    for (let i = 0; i < paths.length; i += 500) {
      const { data } = await db.storage.from(bucket).remove(paths.slice(i, i + 500));
      n += data?.length ?? 0;
    }
    result[bucket] = n;
  }
  return result;
}
