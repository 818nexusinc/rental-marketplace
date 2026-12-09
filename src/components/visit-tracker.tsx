import { headers } from "next/headers";
import { after } from "next/server";
import { channelFromSource } from "@/modules/sharing/links";
import { recordShareEvent, type ShareEventInput } from "@/modules/sharing/attribution";

/**
 * Records a visit that arrived through a shared link (has utm_source). Renders nothing;
 * place inside <Suspense> because it reads request data.
 */
export async function VisitTracker(props: {
  target: ShareEventInput["target"];
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: string;
}) {
  const sp = await props.searchParams;
  const source = typeof sp.utm_source === "string" ? sp.utm_source : null;
  const channel = channelFromSource(source);
  if (!channel) return null;
  const h = await headers();
  const userAgent = h.get("user-agent") ?? "";
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  // Skip link-preview crawlers so a post's preview fetch isn't counted as a visit.
  if (/facebookexternalhit|Twitterbot|LinkedInBot|Pinterest|WhatsApp|Slackbot|TelegramBot|Discordbot/i.test(userAgent)) return null;
  after(() => recordShareEvent({ target: props.target, channel, event: "visit", locale: props.locale, userAgent, ip }));
  return null;
}
