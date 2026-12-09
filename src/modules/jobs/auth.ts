import { createHash, timingSafeEqual } from "node:crypto";

/** Minimum length for CRON_SECRET: a guessable secret would let anyone run the jobs. */
export const MIN_SECRET_LENGTH = 24;

export type JobAuth = "ok" | "not_configured" | "unauthorized";

/** Checks `Authorization: Bearer <CRON_SECRET>` in constant time. */
export function checkJobAuth(header: string | null, secret: string | undefined): JobAuth {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return "not_configured";
  if (!header?.startsWith("Bearer ")) return "unauthorized";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(header.slice(7)), digest(secret)) ? "ok" : "unauthorized";
}
