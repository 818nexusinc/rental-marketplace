"use client";

import { useEffect, useState } from "react";
import { shareIntent, type ShareChannel, type ShareTarget } from "@/modules/sharing/links";

type Locale = "en-CA" | "fr-CA";

const LABELS: Record<string, { en: string; fr: string }> = {
  heading: { en: "Share", fr: "Partager" },
  native: { en: "Share…", fr: "Partager…" },
  facebook: { en: "Facebook", fr: "Facebook" },
  whatsapp: { en: "WhatsApp", fr: "WhatsApp" },
  x: { en: "X", fr: "X" },
  linkedin: { en: "LinkedIn", fr: "LinkedIn" },
  pinterest: { en: "Pinterest", fr: "Pinterest" },
  email: { en: "Email", fr: "Courriel" },
  sms: { en: "Text message", fr: "Texto" },
  instagram: { en: "Copy for Instagram", fr: "Copier pour Instagram" },
  tiktok: { en: "Copy for TikTok", fr: "Copier pour TikTok" },
  copy_link: { en: "Copy link", fr: "Copier le lien" },
  copied: { en: "Link copied", fr: "Lien copié" },
  image: { en: "Download share image", fr: "Télécharger l'image" },
};

const t = (key: string, locale: Locale) => (locale === "fr-CA" ? LABELS[key].fr : LABELS[key].en);

const INTENT_CHANNELS: ShareChannel[] = ["facebook", "whatsapp", "x", "linkedin", "pinterest", "email", "sms"];
const COPY_CHANNELS: ShareChannel[] = ["instagram", "tiktok", "copy_link"];

function beacon(target: ShareTarget, channel: ShareChannel, locale: Locale) {
  const payload = JSON.stringify({ target, channel, locale });
  if (!navigator.sendBeacon?.("/api/share-events", new Blob([payload], { type: "application/json" }))) {
    void fetch("/api/share-events", { method: "POST", body: payload, headers: { "content-type": "application/json" }, keepalive: true });
  }
}

export function SharePanel(props: {
  baseUrl: string;
  target: ShareTarget;
  text: string;
  imagePath: string;
  locale: Locale;
}) {
  const { baseUrl, target, text, imagePath, locale } = props;
  const [copied, setCopied] = useState<ShareChannel | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection after hydration
  useEffect(() => setCanNativeShare(typeof navigator.share === "function"), []);

  async function copy(channel: ShareChannel) {
    const { url } = shareIntent(baseUrl, target, channel, text);
    await navigator.clipboard.writeText(channel === "copy_link" ? url : `${text} ${url}`);
    setCopied(channel);
    beacon(target, channel, locale);
  }

  async function nativeShare() {
    const { url } = shareIntent(baseUrl, target, "native", text);
    try {
      await navigator.share({ title: text, text, url });
      beacon(target, "native", locale);
    } catch {
      // User closed the share sheet.
    }
  }

  const btn = "press inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-white px-4 text-sm font-bold text-ink hover:bg-give";

  return (
    <section aria-labelledby="share-heading" className="flex flex-col gap-3 rounded-3xl border-2 border-dashed border-ink bg-white/60 p-5">
      <h2 id="share-heading" className="flex items-center gap-2 text-lg font-bold text-ink">
        <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true"><circle cx="5" cy="10" r="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="15" cy="4.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="15" cy="15.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M7.2 8.8l5.6-3M7.2 11.2l5.6 3" stroke="currentColor" strokeWidth="2" /></svg>
        {t("heading", locale)}
      </h2>
      <div className="flex flex-wrap gap-2">
        {canNativeShare ? (
          <button type="button" className={`${btn} bg-rent text-white hover:bg-emerald-800`} onClick={nativeShare}>{t("native", locale)}</button>
        ) : null}
        {INTENT_CHANNELS.map((channel) => {
          const intent = shareIntent(baseUrl, target, channel, text);
          return (
            <a
              key={channel}
              className={btn}
              href={intent.href ?? intent.url}
              target={channel === "email" || channel === "sms" ? undefined : "_blank"}
              rel="noopener noreferrer"
              onClick={() => beacon(target, channel, locale)}
            >
              {t(channel, locale)}
            </a>
          );
        })}
        {COPY_CHANNELS.map((channel) => (
          <button key={channel} type="button" className={`${btn} ${copied === channel ? "bg-kelp-soft" : ""}`} onClick={() => copy(channel)}>
            {copied === channel ? <span className="animate-rise" role="status">✓ {t("copied", locale)}</span> : t(channel, locale)}
          </button>
        ))}
        <a className={btn} href={imagePath} download>{t("image", locale)}</a>
      </div>
    </section>
  );
}
