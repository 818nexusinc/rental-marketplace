/**
 * Vendor social sharing (founder priority, 2026-12-08). Every listing and storefront has a
 * public link; each platform gets its own tagged URL so vendors can see which followers came
 * from where. Instagram and TikTok have no web share intent, so they use copy-link plus a
 * downloadable preview image.
 */

export const SHARE_CHANNELS = [
  "facebook", "instagram", "whatsapp", "x", "linkedin", "pinterest", "tiktok", "email", "sms", "copy_link", "native", "qr",
] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number] | "other";

export type ShareTarget =
  | { kind: "listing"; shareCode: string }
  | { kind: "storefront"; handle: string };

const SHARE_CODE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export function isShareCode(value: string): boolean {
  return SHARE_CODE.test(value);
}

export function isHandle(value: string): boolean {
  return HANDLE.test(value);
}

/** Normalizes a vendor's requested handle; returns null if nothing usable is left. */
export function toHandle(input: string): string | null {
  const h = input
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return isHandle(h) ? h : null;
}

export function targetPath(t: ShareTarget): string {
  return t.kind === "listing" ? `/l/${t.shareCode}` : `/v/${t.handle}`;
}

/** Public URL with attribution tags. `ref` marks the vendor's own share vs a customer's re-share. */
export function shareUrl(baseUrl: string, t: ShareTarget, channel: ShareChannel, ref: "vendor" | "customer" = "vendor"): string {
  const url = new URL(targetPath(t), baseUrl);
  url.searchParams.set("utm_source", channel);
  url.searchParams.set("utm_medium", "social_share");
  url.searchParams.set("utm_campaign", t.kind);
  url.searchParams.set("ref", ref);
  return url.toString();
}

export interface ShareIntent {
  channel: ShareChannel;
  /** URL to open in a new window, or null when the UI should copy the link instead. */
  href: string | null;
  url: string;
}

/** Platform share-intent URLs. Text is short and factual; no protection or insurance claims. */
export function shareIntent(baseUrl: string, t: ShareTarget, channel: ShareChannel, text: string): ShareIntent {
  const url = shareUrl(baseUrl, t, channel);
  const u = encodeURIComponent(url);
  const msg = encodeURIComponent(text);
  const both = encodeURIComponent(`${text} ${url}`);
  const hrefs: Partial<Record<ShareChannel, string>> = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    whatsapp: `https://wa.me/?text=${both}`,
    x: `https://x.com/intent/post?text=${msg}&url=${u}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
    pinterest: `https://pinterest.com/pin/create/button/?url=${u}&description=${msg}`,
    email: `mailto:?subject=${msg}&body=${both}`,
    sms: `sms:?&body=${both}`,
  };
  return { channel, href: hrefs[channel] ?? null, url };
}

/** Maps an incoming utm_source to a channel we record; unknown values become "other". */
export function channelFromSource(source: string | null | undefined): ShareChannel | null {
  if (!source) return null;
  const s = source.toLowerCase();
  if ((SHARE_CHANNELS as readonly string[]).includes(s)) return s as ShareChannel;
  if (s === "fb" || s === "messenger") return "facebook";
  if (s === "ig") return "instagram";
  if (s === "twitter") return "x";
  return "other";
}

/** Default share text, in the visitor-facing locale. */
export function defaultShareText(
  locale: "en-CA" | "fr-CA",
  l: { title: string; vendorName: string; canRent: boolean; canBuy: boolean; giveaway?: boolean },
): string {
  if (l.giveaway) {
    return locale === "fr-CA" ? `À donner gratuitement : ${l.title}, chez ${l.vendorName}` : `Free to a good home: ${l.title}, from ${l.vendorName}`;
  }
  if (locale === "fr-CA") {
    const how = l.canRent && l.canBuy ? "à louer ou à vendre" : l.canRent ? "à louer" : "à vendre";
    return `${l.title}, ${how} chez ${l.vendorName}`;
  }
  const how = l.canRent && l.canBuy ? "for rent or sale" : l.canRent ? "for rent" : "for sale";
  return `${l.title}, ${how} from ${l.vendorName}`;
}
