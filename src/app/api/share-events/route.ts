import { after } from "next/server";
import { z } from "zod";
import { channelFromSource, isHandle, isShareCode } from "@/modules/sharing/links";
import { recordShareEvent } from "@/modules/sharing/attribution";
import { rateLimit, visitorKey } from "@/lib/security/guard";

const body = z.object({
  target: z.union([
    z.object({ kind: z.literal("listing"), shareCode: z.string().refine(isShareCode) }),
    z.object({ kind: z.literal("storefront"), handle: z.string().refine(isHandle) }),
  ]),
  channel: z.string().max(20),
  locale: z.enum(["en-CA", "fr-CA"]).default("en-CA"),
});

/** Beacon from the share panel when someone taps a share button. Always answers 202. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const channel = channelFromSource(parsed.data.channel) ?? "other";
  const userAgent = request.headers.get("user-agent") ?? "";
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  // Stops one machine from inflating share stats: 60 a minute is far more than a person taps.
  if (!(await rateLimit("share_events", await visitorKey(request.headers), 60, 60))) return new Response(null, { status: 202 });
  after(() =>
    recordShareEvent({ target: parsed.data.target, channel, event: "share_clicked", locale: parsed.data.locale, userAgent, ip }),
  );
  return new Response(null, { status: 202 });
}
