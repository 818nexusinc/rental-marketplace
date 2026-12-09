import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import type { ShareChannel } from "./links";

/**
 * Anonymous visitor key: a salted hash of user agent + IP + UTC day. The raw IP is never
 * stored, and the daily rotation stops long-term tracking of a person across days.
 */
export function visitorHash(salt: string, userAgent: string, ip: string, day: string): string {
  return createHash("sha256").update(`${salt}|${day}|${ip}|${userAgent}`).digest("base64url").slice(0, 22);
}

export interface ShareEventInput {
  target: { kind: "listing"; shareCode: string } | { kind: "storefront"; handle: string };
  channel: ShareChannel;
  event: "share_clicked" | "visit";
  locale: string;
  userAgent: string;
  ip: string;
}

/**
 * Records a share or visit for vendor stats. Best effort: attribution must never break a page,
 * so it is skipped (and logged) when the service role or salt is not configured.
 */
export async function recordShareEvent(input: ShareEventInput): Promise<"recorded" | "duplicate" | "skipped" | "unknown_target"> {
  const env = serverEnv();
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SHARE_VISITOR_SALT) {
    console.warn("share attribution skipped: SUPABASE_SERVICE_ROLE_KEY or SHARE_VISITOR_SALT not set");
    return "skipped";
  }
  const db = createSupabaseAdminClient();

  let organizationId: string | null = null;
  let productId: string | null = null;
  if (input.target.kind === "listing") {
    const { data } = await db.from("products").select("id, organization_id")
      .eq("share_code", input.target.shareCode).eq("status", "published").maybeSingle();
    organizationId = data?.organization_id ?? null;
    productId = data?.id ?? null;
  } else {
    const { data } = await db.from("organizations").select("id")
      .eq("handle", input.target.handle).eq("status", "active").maybeSingle();
    organizationId = data?.id ?? null;
  }
  if (!organizationId) return "unknown_target";

  const day = new Date().toISOString().slice(0, 10);
  const { error } = await db.from("share_events").insert({
    organization_id: organizationId,
    product_id: productId,
    channel: input.channel,
    event: input.event,
    locale: input.locale,
    visitor_hash: visitorHash(env.SHARE_VISITOR_SALT, input.userAgent, input.ip, day),
  });
  if (error?.code === "23505") return "duplicate";
  if (error) {
    console.error("share attribution insert failed", error.message);
    return "skipped";
  }
  return "recorded";
}
