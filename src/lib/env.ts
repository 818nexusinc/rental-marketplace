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
  /** GST/HST via Stripe Tax on every order (founder decision 2026-12-09). */
  STRIPE_TAX_MODE: mode,
  STRIPE_SECRET_KEY: z.string().optional(),
  /** Restricted key that may read date of birth from Stripe Identity checks (18+ rule). */
  STRIPE_IDENTITY_RESULTS_KEY: z.string().optional(),
  /** Signing secret of the Stripe event destination for connected-account events. */
  STRIPE_ACCOUNTS_WEBHOOK_SECRET: z.string().optional(),
  /** Signing secret of the Stripe event destination for the platform's own payment events. */
  STRIPE_PAYMENTS_WEBHOOK_SECRET: z.string().optional(),
  GOOGLE_MAPS_MODE: mode,
  GOOGLE_MAPS_SERVER_KEY: z.string().optional(),
  /** AI listing assistant (Claude). Off unless a mode is set and the key is present. */
  ANTHROPIC_MODE: mode,
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Transactional email via Resend. sandbox = only EMAIL_TEST_RECIPIENTS get mail; production needs founder approval. */
  RESEND_MODE: mode,
  RESEND_API_KEY: z.string().optional(),
  /** Sender, e.g. "Rental Marketplace <hello@yourdomain.ca>". Default onboarding@resend.dev only reaches the Resend account's own address. */
  EMAIL_FROM: z.string().optional(),
  /** Comma-separated addresses allowed to receive email in sandbox mode. */
  EMAIL_TEST_RECIPIENTS: z.string().optional(),
  /** Random string (24+ chars). Vercel sends it to the scheduled jobs in vercel.json; without it they don't run. */
  CRON_SECRET: z.string().optional(),
  /** Phone codes are sent by the SMS provider configured in Supabase Auth (Twilio Verify). */
  PHONE_VERIFICATION_MODE: mode,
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

/**
 * The site's public base URL for share links, email links and previews.
 * Vercel previews use their own branch URL, so links shared from a preview open that preview.
 * Production uses NEXT_PUBLIC_SITE_URL, else Vercel's production domain.
 */
export function siteUrl(source: Record<string, string | undefined> = process.env): string {
  const https = (host?: string) => (host ? `https://${host}` : undefined);
  const url = source.VERCEL_ENV === "preview"
    ? https(source.VERCEL_BRANCH_URL) ?? https(source.VERCEL_URL)
    : source.NEXT_PUBLIC_SITE_URL ?? https(source.VERCEL_PROJECT_PRODUCTION_URL);
  return (url ?? "http://localhost:3000").replace(/\/$/, "");
}
