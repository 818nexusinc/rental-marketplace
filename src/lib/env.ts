import { z } from "zod";

/**
 * Server environment. Secrets live only in env vars (Vercel project settings / .env.local),
 * never in the database or client bundles. Provider modes default to "disabled".
 */
const mode = z.enum(["disabled", "sandbox", "production"]).default("disabled");

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  /** Salt for anonymous daily visitor hashes in share attribution. */
  SHARE_VISITOR_SALT: z.string().min(16).optional(),
  STRIPE_CONNECT_MODE: mode,
  STRIPE_IDENTITY_MODE: mode,
  STRIPE_SECRET_KEY: z.string().optional(),
  GOOGLE_MAPS_MODE: mode,
  GOOGLE_MAPS_SERVER_KEY: z.string().optional(),
  ANTHROPIC_MODE: mode,
  RESEND_MODE: mode,
  FREIGHTCOM_MODE: mode,
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

export function serverEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  if (source === process.env && cached) return cached;
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${fields}. See .env.example.`);
  }
  if (source === process.env) cached = parsed.data;
  return parsed.data;
}
